import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DecodedIdToken } from 'firebase-admin/auth';
import { AppConfigService } from '../config/app-config.service';
import {
  CreateAppRoleDto,
  CreateAppUserDto,
  CreateWorkAreaDto,
  RolePermissionDto,
  UpdateAppRoleDto,
  UpdateAppUserDto,
  UpdateWorkAreaDto,
  UserPermissionOverrideDto,
} from '../common/dto';
import { PermissionAction } from '../common/enums';
import {
  AppRole,
  AppUser,
  CurrentUserProfile,
  OrderResponsibleOption,
  RolePermissionEntry,
  UserPermissionOverrideEntry,
  WorkArea,
} from '../common/interfaces';
import { PrismaService } from '../prisma/prisma.service';
import { ADMIN_ROLE_ID, buildUniqueAreaSlug } from './user-access.bootstrap';
import { UserAccessBootstrapService } from './user-access.bootstrap';
import {
  mapAppRoleFromDb,
  mapAppUserFromDb,
  mapWorkAreaFromDb,
} from './user-access.mapper';
import {
  hasPermission,
  normalizeRolePermissions,
  isAdminPermission,
  resolvePermissions,
  userIsAdmin,
} from './user-access.util';
import {
  assertUniqueFirebaseUid as assertFirebaseUidIsUnique,
  assertUniqueUserEmail as assertEmailIsUnique,
  mapRolePermissions as mapRolePermissionEntries,
  mapUserOverrides as mapUserOverrideEntries,
  validatePermissionReferences as validatePermissionAreaRefs,
} from './user-access.checks';

@Injectable()
export class UserAccessService {
  private static readonly PROFILE_CACHE_TTL_MS = 60_000;

  private readonly profileCache = new Map<
    string,
    { profile: CurrentUserProfile; expiresAt: number }
  >();

  constructor(
    private readonly prismaService: PrismaService,
    private readonly bootstrap: UserAccessBootstrapService,
    private readonly config?: AppConfigService,
  ) {}

  private db() {
    if (!this.prismaService.isConfigured()) {
      throw new ServiceUnavailableException(
        'Usuarios y permisos requieren DATABASE_URL configurada',
      );
    }
    return this.prismaService.prisma;
  }

  /** Invalida el cache de perfiles usados por el guard global. */
  invalidateAccessCache(): void {
    this.profileCache.clear();
  }

  async listWorkAreas(): Promise<WorkArea[]> {
    const rows = await this.db().workArea.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return rows.map(mapWorkAreaFromDb);
  }

  async findWorkArea(id: string): Promise<WorkArea> {
    const row = await this.db().workArea.findUnique({ where: { id } });
    if (!row) {
      throw new NotFoundException(`Área ${id} no encontrada`);
    }
    return mapWorkAreaFromDb(row);
  }

  async createWorkArea(data: CreateWorkAreaDto): Promise<WorkArea> {
    const name = data.name.trim();
    if (!name) {
      throw new BadRequestException('El nombre del área es obligatorio');
    }

    const existing = await this.db().workArea.findMany({
      select: { slug: true },
    });
    const slug =
      data.slug?.trim() ||
      buildUniqueAreaSlug(name, new Set(existing.map((row) => row.slug)));

    if (existing.some((row) => row.slug === slug)) {
      throw new ConflictException('Ya existe un área con ese identificador');
    }

    const maxSort = await this.db().workArea.aggregate({
      _max: { sortOrder: true },
    });
    const now = new Date();
    const row = await this.db().workArea.create({
      data: {
        id: await this.nextId('area', 'workArea'),
        name,
        slug,
        active: data.active ?? true,
        sortOrder: data.sortOrder ?? (maxSort._max.sortOrder ?? 0) + 1,
        createdAt: now,
        updatedAt: now,
      },
    });
    return mapWorkAreaFromDb(row);
  }

  async updateWorkArea(id: string, data: UpdateWorkAreaDto): Promise<WorkArea> {
    const current = await this.findWorkArea(id);
    const name = data.name !== undefined ? data.name.trim() : current.name;
    if (!name) {
      throw new BadRequestException('El nombre del área es obligatorio');
    }

    if (data.active === false && current.active) {
      await this.assertAreaCanDeactivate(id);
    }

    let slug = current.slug;
    if (data.slug !== undefined) {
      slug = data.slug.trim();
      if (!slug) {
        throw new BadRequestException(
          'El identificador del área es obligatorio',
        );
      }
      const duplicate = await this.db().workArea.findFirst({
        where: { slug, NOT: { id } },
      });
      if (duplicate) {
        throw new ConflictException('Ya existe un área con ese identificador');
      }
    }

    const row = await this.db().workArea.update({
      where: { id },
      data: {
        name,
        slug,
        active: data.active ?? current.active,
        sortOrder: data.sortOrder ?? current.sortOrder,
        updatedAt: new Date(),
      },
    });
    return mapWorkAreaFromDb(row);
  }

  async removeWorkArea(id: string): Promise<void> {
    const area = await this.findWorkArea(id);
    await this.assertAreaCanDeactivate(area.id);

    const permissionCount = await this.db().rolePermission.count({
      where: { areaId: id },
    });
    if (permissionCount > 0) {
      throw new ConflictException(
        'No se puede eliminar un área referenciada en permisos de roles',
      );
    }

    await this.db().workArea.delete({ where: { id } });
  }

  async listRoles(): Promise<AppRole[]> {
    const rows = await this.db().appRole.findMany({
      include: { permissions: true },
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
    });
    return rows.map(mapAppRoleFromDb);
  }

  async findRole(id: string): Promise<AppRole> {
    const row = await this.db().appRole.findUnique({
      where: { id },
      include: { permissions: true },
    });
    if (!row) {
      throw new NotFoundException(`Rol ${id} no encontrado`);
    }
    return mapAppRoleFromDb(row);
  }

  async createRole(data: CreateAppRoleDto): Promise<AppRole> {
    const name = data.name.trim();
    if (!name) {
      throw new BadRequestException('El nombre del rol es obligatorio');
    }

    const permissions = normalizeRolePermissions(
      this.mapRolePermissions(data.permissions ?? []),
    );
    await this.validatePermissionReferences(permissions);

    const now = new Date();
    const row = await this.db().appRole.create({
      data: {
        id: await this.nextId('role', 'appRole'),
        name,
        description: data.description?.trim() || null,
        isSystem: false,
        createdAt: now,
        updatedAt: now,
        permissions: {
          create: permissions.map((permission, index) => ({
            id: `perm-${Date.now()}-${index}`,
            areaId: permission.areaId,
            action: permission.action,
          })),
        },
      },
      include: { permissions: true },
    });
    this.invalidateAccessCache();
    return mapAppRoleFromDb(row);
  }

  async updateRole(id: string, data: UpdateAppRoleDto): Promise<AppRole> {
    const current = await this.findRole(id);
    const name = data.name !== undefined ? data.name.trim() : current.name;
    if (!name) {
      throw new BadRequestException('El nombre del rol es obligatorio');
    }

    const permissions =
      data.permissions !== undefined
        ? normalizeRolePermissions(this.mapRolePermissions(data.permissions))
        : current.permissions;

    if (data.permissions !== undefined) {
      await this.validatePermissionReferences(permissions);
    }

    if (current.isSystem && data.permissions !== undefined) {
      const kept = new Set(
        permissions.map((entry) => `${entry.action}:${entry.areaId ?? '*'}`),
      );
      const losesAdmin = current.permissions.some(
        (entry) =>
          isAdminPermission(entry.action) &&
          !kept.has(`${entry.action}:${entry.areaId ?? '*'}`),
      );
      if (losesAdmin) {
        throw new ConflictException(
          'Un rol del sistema no puede perder sus permisos de administración',
        );
      }
    }
    if (data.permissions !== undefined) {
      await this.assertAdminRemains({
        roleId: id,
        rolePermissions: permissions,
      });
    }

    const now = new Date();
    await this.db().$transaction([
      this.db().rolePermission.deleteMany({ where: { roleId: id } }),
      this.db().appRole.update({
        where: { id },
        data: {
          name,
          description:
            data.description !== undefined
              ? data.description.trim() || null
              : (current.description ?? null),
          updatedAt: now,
          permissions: {
            create: permissions.map((permission, index) => ({
              id: `perm-${id}-${index}`,
              areaId: permission.areaId,
              action: permission.action,
            })),
          },
        },
      }),
    ]);

    this.invalidateAccessCache();
    return this.findRole(id);
  }

  async removeRole(id: string): Promise<void> {
    const role = await this.findRole(id);
    if (role.isSystem) {
      throw new ConflictException('No se puede eliminar un rol del sistema');
    }

    const assigned = await this.db().userRole.count({ where: { roleId: id } });
    if (assigned > 0) {
      throw new ConflictException(
        'No se puede eliminar un rol asignado a usuarios',
      );
    }

    await this.db().appRole.delete({ where: { id } });
    this.invalidateAccessCache();
  }

  /**
   * Usuarios que pueden quedar como responsable de un pedido.
   * Con auth: solo quienes tienen firebaseUid (el actor al mover es ese uid).
   * Sin auth (local): también usuarios activos sin firebaseUid, con id
   * `local:<id>` para que el frontend pueda elegirlos y mostrar el nombre.
   */
  async listOrderResponsibles(): Promise<OrderResponsibleOption[]> {
    const requireAuth = !!this.config?.requireAuth;
    const rows = await this.db().appUser.findMany({
      where: requireAuth
        ? { active: true, firebaseUid: { not: null } }
        : { active: true },
      select: {
        id: true,
        displayName: true,
        firebaseUid: true,
        active: true,
      },
      orderBy: { displayName: 'asc' },
    });
    return rows.flatMap((row) => {
      const firebaseUid = row.firebaseUid?.trim();
      if (firebaseUid) {
        return [
          {
            id: row.id,
            displayName: row.displayName,
            firebaseUid,
            active: row.active,
          },
        ];
      }
      if (requireAuth) return [];
      return [
        {
          id: row.id,
          displayName: row.displayName,
          firebaseUid: `local:${row.id}`,
          active: row.active,
        },
      ];
    });
  }

  async listUsers(): Promise<AppUser[]> {
    const rows = await this.db().appUser.findMany({
      include: {
        userRoles: true,
        permissionOverrides: true,
      },
      orderBy: [{ active: 'desc' }, { displayName: 'asc' }],
    });
    return rows.map(mapAppUserFromDb);
  }

  async findUser(id: string): Promise<AppUser> {
    const row = await this.db().appUser.findUnique({
      where: { id },
      include: {
        userRoles: true,
        permissionOverrides: true,
      },
    });
    if (!row) {
      throw new NotFoundException(`Usuario ${id} no encontrado`);
    }
    return mapAppUserFromDb(row);
  }

  async createUser(data: CreateAppUserDto): Promise<AppUser> {
    const email = data.email.trim().toLowerCase();
    const displayName = data.displayName.trim();
    if (!displayName) {
      throw new BadRequestException('El nombre es obligatorio');
    }

    await this.assertUniqueUserEmail(email);
    if (data.firebaseUid) {
      await this.assertUniqueFirebaseUid(data.firebaseUid);
    }

    const roleIds = data.roleIds ?? [];
    await this.validateRoleIds(roleIds);
    const overrides = this.mapUserOverrides(data.permissionOverrides ?? []);
    await this.validatePermissionReferences(overrides);

    const now = new Date();
    const row = await this.db().appUser.create({
      data: {
        id: await this.nextId('user', 'appUser'),
        email,
        displayName,
        firebaseUid: data.firebaseUid?.trim() || null,
        active: data.active ?? true,
        createdAt: now,
        updatedAt: now,
        userRoles: {
          create: roleIds.map((roleId) => ({ roleId })),
        },
        permissionOverrides: {
          create: overrides.map((override, index) => ({
            id: `override-${Date.now()}-${index}`,
            areaId: override.areaId ?? null,
            action: override.action,
            granted: override.granted,
          })),
        },
      },
      include: {
        userRoles: true,
        permissionOverrides: true,
      },
    });
    this.invalidateAccessCache();
    return mapAppUserFromDb(row);
  }

  async updateUser(id: string, data: UpdateAppUserDto): Promise<AppUser> {
    const current = await this.findUser(id);
    const email =
      data.email !== undefined
        ? data.email.trim().toLowerCase()
        : current.email;
    const displayName =
      data.displayName !== undefined
        ? data.displayName.trim()
        : current.displayName;

    if (!displayName) {
      throw new BadRequestException('El nombre es obligatorio');
    }

    if (email !== current.email) {
      await this.assertUniqueUserEmail(email, id);
    }

    if (data.firebaseUid !== undefined) {
      const uid = data.firebaseUid?.trim() || null;
      if (uid && uid !== current.firebaseUid) {
        await this.assertUniqueFirebaseUid(uid, id);
      }
    }

    if (data.roleIds !== undefined) {
      await this.validateRoleIds(data.roleIds);
    }

    const overrides = data.permissionOverrides;
    if (overrides !== undefined) {
      await this.validatePermissionReferences(this.mapUserOverrides(overrides));
    }

    await this.assertAdminRemains({
      userId: id,
      userChange: {
        active: data.active ?? current.active,
        roleIds: data.roleIds ?? current.roleIds,
        permissionOverrides: overrides
          ? this.mapUserOverrides(overrides)
          : current.permissionOverrides,
      },
    });

    const now = new Date();
    const operations = [
      this.db().userRole.deleteMany({ where: { userId: id } }),
      this.db().userPermissionOverride.deleteMany({ where: { userId: id } }),
      this.db().appUser.update({
        where: { id },
        data: {
          email,
          displayName,
          firebaseUid:
            data.firebaseUid !== undefined
              ? data.firebaseUid?.trim() || null
              : (current.firebaseUid ?? null),
          active: data.active ?? current.active,
          updatedAt: now,
          userRoles: {
            create: (data.roleIds ?? current.roleIds).map((roleId) => ({
              roleId,
            })),
          },
          permissionOverrides: {
            create: (overrides ?? current.permissionOverrides).map(
              (override, index) => ({
                id: `override-${id}-${index}`,
                areaId: override.areaId ?? null,
                action: override.action,
                granted: override.granted,
              }),
            ),
          },
        },
      }),
    ];

    await this.db().$transaction(operations);
    this.invalidateAccessCache();
    return this.findUser(id);
  }

  /**
   * Cuenta administradores activos como quedarían tras un cambio hipotético.
   * `userChange`: usuario modificado (o `null` si se borra). `roleChange`:
   * permisos nuevos de un rol.
   */
  private async countActiveAdmins(scenario: {
    userId?: string;
    userChange?: Pick<
      AppUser,
      'active' | 'roleIds' | 'permissionOverrides'
    > | null;
    roleId?: string;
    rolePermissions?: AppRole['permissions'];
  }): Promise<number> {
    const [userRows, roles] = await Promise.all([
      this.db().appUser.findMany({
        include: { userRoles: true, permissionOverrides: true },
      }),
      this.listRoles(),
    ]);
    const effectiveRoles = roles.map((role) =>
      role.id === scenario.roleId && scenario.rolePermissions
        ? { ...role, permissions: scenario.rolePermissions }
        : role,
    );
    let users = userRows.map(mapAppUserFromDb);
    if (scenario.userId) {
      users =
        scenario.userChange === null
          ? users.filter((user) => user.id !== scenario.userId)
          : users.map((user) =>
              user.id === scenario.userId && scenario.userChange
                ? { ...user, ...scenario.userChange }
                : user,
            );
    }
    return users.filter((user) => {
      if (!user.active) return false;
      const userRoles = effectiveRoles.filter((role) =>
        user.roleIds.includes(role.id),
      );
      return userIsAdmin(
        resolvePermissions(userRoles, user.permissionOverrides),
      );
    }).length;
  }

  /** Hay al menos un administrador activo en la base. */
  async hasActiveAdmin(): Promise<boolean> {
    return (await this.countActiveAdmins({})) > 0;
  }

  private async assertAdminRemains(
    scenario: Parameters<UserAccessService['countActiveAdmins']>[0],
  ): Promise<void> {
    const before = await this.countActiveAdmins({});
    if (before === 0) return;
    const after = await this.countActiveAdmins(scenario);
    if (after === 0) {
      throw new ConflictException(
        'Tiene que quedar al menos un administrador activo',
      );
    }
  }

  async removeUser(id: string, actorId?: string): Promise<void> {
    await this.findUser(id);
    if (actorId && actorId === id) {
      throw new ConflictException('No podés eliminar tu propio usuario');
    }
    await this.assertAdminRemains({ userId: id, userChange: null });
    await this.db().appUser.delete({ where: { id } });
    this.invalidateAccessCache();
  }

  async resolveCurrentUser(
    token?: DecodedIdToken,
  ): Promise<CurrentUserProfile | null> {
    if (!token?.uid) return null;

    const cached = this.getCachedProfile(token.uid);
    if (cached) return cached;

    try {
      // El email solo identifica si Firebase lo verificó: si no, cualquiera
      // podría registrarse con el email de otro usuario y entrar como él.
      const verifiedEmail =
        token.email_verified === true ? token.email?.toLowerCase() : undefined;

      const adminEmail = this.config?.adminEmail;
      let user =
        verifiedEmail && adminEmail && verifiedEmail === adminEmail
          ? await this.ensureConfiguredAdmin(token, verifiedEmail)
          : await this.findUserByFirebaseUid(token.uid);
      if (!user && verifiedEmail) {
        const byEmail = await this.findUserByEmail(verifiedEmail);
        // Un usuario ya vinculado a otra cuenta de Firebase no se re-vincula.
        if (byEmail && !byEmail.firebaseUid) user = byEmail;
      }

      if (!user && verifiedEmail) {
        // syncDefaults solo acá: hace falta el rol admin antes del primer alta.
        await this.bootstrap.syncDefaults();
        const userCount = await this.db().appUser.count();
        if (userCount === 0) {
          user = await this.bootstrapFirstAdmin(token);
        }
      }

      if (!user) return null;

      if (!user.firebaseUid) {
        user = await this.linkFirebaseUid(user.id, token.uid);
      }

      if (!user.active) {
        throw new ForbiddenException('Tu usuario está desactivado');
      }

      const roles = await this.loadRolesForUser(user.roleIds);
      const permissions = resolvePermissions(roles, user.permissionOverrides);

      const profile: CurrentUserProfile = {
        ...user,
        roles,
        permissions,
        isAdmin: userIsAdmin(permissions),
      };
      this.setCachedProfile(token.uid, profile);
      return profile;
    } catch (error) {
      if (this.isMissingSchemaError(error)) {
        throw new ServiceUnavailableException(
          'Usuarios y permisos no están disponibles',
        );
      }
      throw error;
    }
  }

  private getCachedProfile(uid: string): CurrentUserProfile | null {
    const entry = this.profileCache.get(uid);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.profileCache.delete(uid);
      return null;
    }
    return entry.profile;
  }

  private setCachedProfile(uid: string, profile: CurrentUserProfile): void {
    this.profileCache.set(uid, {
      profile,
      expiresAt: Date.now() + UserAccessService.PROFILE_CACHE_TTL_MS,
    });
  }

  assertActorCanManage(
    actor: CurrentUserProfile | null,
    action: PermissionAction,
  ): void {
    if (!actor) {
      throw new ForbiddenException('Autenticación requerida');
    }
    if (!hasPermission(actor.permissions, action)) {
      throw new ForbiddenException('No tenés permiso para esta acción');
    }
  }

  private isMissingSchemaError(error: unknown): boolean {
    const message = error instanceof Error ? error.message : String(error);
    return message.includes('does not exist');
  }

  /**
   * El email de ADMIN_EMAIL (verificado por Firebase) siempre entra como
   * administrador activo: se crea si no existe y se le restituye el rol si lo
   * perdió. Así el dueño nunca queda afuera, sin depender del orden de login.
   */
  private async ensureConfiguredAdmin(
    token: DecodedIdToken,
    email: string,
  ): Promise<AppUser> {
    await this.bootstrap.syncDefaults();

    const existing =
      (await this.findUserByFirebaseUid(token.uid)) ??
      (await this.findUserByEmail(email));

    if (!existing) {
      return this.createUser({
        email,
        displayName: this.displayNameFromToken(token, email),
        firebaseUid: token.uid,
        roleIds: [ADMIN_ROLE_ID],
        active: true,
      });
    }

    if (existing.active && existing.roleIds.includes(ADMIN_ROLE_ID)) {
      return existing;
    }

    return this.updateUser(existing.id, {
      active: true,
      roleIds: [...new Set([...existing.roleIds, ADMIN_ROLE_ID])],
    });
  }

  private displayNameFromToken(token: DecodedIdToken, email?: string): string {
    return (
      (token.name as string | undefined)?.trim() ||
      email?.split('@')[0] ||
      'Administrador'
    );
  }

  private async bootstrapFirstAdmin(token: DecodedIdToken): Promise<AppUser> {
    const email = token.email?.trim().toLowerCase();
    const displayName = this.displayNameFromToken(token, email);

    if (!email) {
      throw new BadRequestException(
        'La cuenta de Firebase debe tener email para crear el administrador inicial',
      );
    }

    return this.createUser({
      email,
      displayName,
      firebaseUid: token.uid,
      roleIds: [ADMIN_ROLE_ID],
      active: true,
    });
  }

  private async linkFirebaseUid(
    userId: string,
    firebaseUid: string,
  ): Promise<AppUser> {
    await this.assertUniqueFirebaseUid(firebaseUid, userId);
    await this.db().appUser.update({
      where: { id: userId },
      data: { firebaseUid, updatedAt: new Date() },
    });
    return this.findUser(userId);
  }

  private async findUserByFirebaseUid(uid: string): Promise<AppUser | null> {
    const row = await this.db().appUser.findUnique({
      where: { firebaseUid: uid },
      include: {
        userRoles: true,
        permissionOverrides: true,
      },
    });
    return row ? mapAppUserFromDb(row) : null;
  }

  private async findUserByEmail(email: string): Promise<AppUser | null> {
    if (!email) return null;
    const row = await this.db().appUser.findFirst({
      where: { email },
      include: {
        userRoles: true,
        permissionOverrides: true,
      },
    });
    return row ? mapAppUserFromDb(row) : null;
  }

  private async loadRolesForUser(roleIds: string[]): Promise<AppRole[]> {
    if (roleIds.length === 0) return [];
    const rows = await this.db().appRole.findMany({
      where: { id: { in: roleIds } },
      include: { permissions: true },
    });
    return rows.map(mapAppRoleFromDb);
  }

  private async validateRoleIds(roleIds: string[]): Promise<void> {
    if (roleIds.length === 0) return;
    const count = await this.db().appRole.count({
      where: { id: { in: roleIds } },
    });
    if (count !== roleIds.length) {
      throw new BadRequestException('Uno o más roles no existen');
    }
  }

  private async validatePermissionReferences(
    permissions: Array<RolePermissionEntry | UserPermissionOverrideEntry>,
  ): Promise<void> {
    await validatePermissionAreaRefs(this.db(), permissions);
  }

  private async assertUniqueUserEmail(
    email: string,
    excludeId?: string,
  ): Promise<void> {
    await assertEmailIsUnique(this.db(), email, excludeId);
  }

  private async assertUniqueFirebaseUid(
    firebaseUid: string,
    excludeId?: string,
  ): Promise<void> {
    await assertFirebaseUidIsUnique(this.db(), firebaseUid, excludeId);
  }

  private assertAreaCanDeactivate(areaId: string): Promise<void> {
    // Cuando las tareas tengan areaId, validar estados activos (§22).
    void areaId;
    return Promise.resolve();
  }

  private mapRolePermissions(
    permissions: RolePermissionDto[],
  ): RolePermissionEntry[] {
    return mapRolePermissionEntries(permissions);
  }

  private mapUserOverrides(
    overrides: UserPermissionOverrideDto[],
  ): UserPermissionOverrideEntry[] {
    return mapUserOverrideEntries(overrides);
  }

  private async nextId(
    prefix: string,
    model: 'workArea' | 'appRole' | 'appUser',
  ): Promise<string> {
    const db = this.db();
    const rows =
      model === 'workArea'
        ? await db.workArea.findMany({ select: { id: true } })
        : model === 'appRole'
          ? await db.appRole.findMany({ select: { id: true } })
          : await db.appUser.findMany({ select: { id: true } });

    const numbers = rows
      .map((row) => parseInt(row.id.split('-')[1] ?? '0', 10))
      .filter((value) => !Number.isNaN(value));
    const next = numbers.length > 0 ? Math.max(...numbers) + 1 : 1;
    return `${prefix}-${next}`;
  }
}
