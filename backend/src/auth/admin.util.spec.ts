import { ForbiddenException, Logger } from '@nestjs/common';
import type { Request } from 'express';
import { CurrentUserProfile } from '../common/interfaces';
import { assertAdmin, canActAsAdmin } from './admin.util';

describe('assertAdmin', () => {
  const user = { uid: 'firebase-1' } as Request['user'];

  it('admin logueado pasa', () => {
    expect(() =>
      assertAdmin(
        { user, appUser: { isAdmin: true } as CurrentUserProfile },
        true,
      ),
    ).not.toThrow();
  });

  it('usuario no admin → 403', () => {
    expect(() =>
      assertAdmin(
        { user, appUser: { isAdmin: false } as CurrentUserProfile },
        true,
      ),
    ).toThrow(ForbiddenException);
  });

  it('una llave de agente nunca pasa, ni en local', () => {
    expect(() =>
      assertAdmin(
        { apiKey: { id: 'key-1', name: 'Bot', scopes: ['catalogo:leer'] } },
        false,
      ),
    ).toThrow(ForbiddenException);
  });

  it('en local sin login (REQUIRE_AUTH=false) pasa', () => {
    expect(() => assertAdmin({}, false)).not.toThrow();
  });

  it('sin login con REQUIRE_AUTH=true → 403', () => {
    expect(() => assertAdmin({}, true)).toThrow(ForbiddenException);
  });
});

describe('canActAsAdmin (§16.2, §22)', () => {
  const withAdmins = { hasActiveAdmin: jest.fn().mockResolvedValue(true) };
  const withoutAdmins = { hasActiveAdmin: jest.fn().mockResolvedValue(false) };

  it('admin puede', async () => {
    await expect(
      canActAsAdmin(
        { appUser: { isAdmin: true } as CurrentUserProfile },
        true,
        withAdmins,
      ),
    ).resolves.toBe(true);
  });

  it('no admin no puede si hay algún admin activo', async () => {
    await expect(
      canActAsAdmin(
        { appUser: { isAdmin: false } as CurrentUserProfile },
        true,
        withAdmins,
      ),
    ).resolves.toBe(false);
  });

  it('sin ningún admin activo no se restringe y se avisa en el log', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    await expect(
      canActAsAdmin(
        { appUser: { isAdmin: false } as CurrentUserProfile },
        true,
        withoutAdmins,
      ),
    ).resolves.toBe(true);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('con REQUIRE_AUTH=false no cambia nada', async () => {
    const userAccess = { hasActiveAdmin: jest.fn() };
    await expect(
      canActAsAdmin(
        { appUser: { isAdmin: false } as CurrentUserProfile },
        false,
        userAccess,
      ),
    ).resolves.toBe(true);
    expect(userAccess.hasActiveAdmin).not.toHaveBeenCalled();
  });

  it('una llave de agente no puede', async () => {
    await expect(
      canActAsAdmin(
        { apiKey: { id: 'key-1', name: 'Bot', scopes: [] } },
        true,
        withoutAdmins,
      ),
    ).resolves.toBe(false);
  });
});
