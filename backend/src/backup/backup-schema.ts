import { Prisma } from '@prisma/client';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';

export interface BackupField {
  name: string;
  /** Tipo de Prisma (`String`, `DateTime`, `Json`… o el nombre del enum). */
  type: string;
  optional: boolean;
}

export interface BackupModel {
  name: string;
  /** Solo columnas: escalares y enums. */
  fields: BackupField[];
  idFields: string[];
  /** Modelos referenciados por clave foránea. */
  dependsOn: string[];
}

export const BACKUP_MODELS = Symbol('BACKUP_MODELS');

interface DmmfModel {
  name: string;
  fields: ReadonlyArray<{ name: string; kind: string; type: string }>;
}

interface SchemaField {
  name: string;
  type: string;
  optional: boolean;
  list: boolean;
  isId: boolean;
  owner: boolean;
}

interface SchemaModel {
  fields: SchemaField[];
  compositeId: string[];
}

/**
 * Modelos y columnas salen del datamodel del cliente. Prisma 7 lo recorta (sin
 * obligatoriedad, id ni claves foráneas), así que eso se lee del esquema que
 * `prisma generate` copia junto al cliente.
 */
export function readBackupModels(): BackupModel[] {
  const clientDir = dirname(require.resolve('.prisma/client/index'));
  return buildBackupModels(
    Prisma.dmmf.datamodel.models,
    readFileSync(join(clientDir, 'schema.prisma'), 'utf8'),
  );
}

/** Devuelve los modelos en orden de claves foráneas (primero los referidos). */
export function buildBackupModels(
  dmmfModels: ReadonlyArray<DmmfModel>,
  schema: string,
): BackupModel[] {
  const parsed = parseSchema(schema);
  const models = dmmfModels.map((model): BackupModel => {
    const source = parsed.get(model.name);
    if (!source) throw new Error(`El esquema no tiene ${model.name}`);
    const byName = new Map(source.fields.map((field) => [field.name, field]));

    const fields = model.fields
      .filter((field) => field.kind === 'scalar' || field.kind === 'enum')
      .map((field) => {
        const info = byName.get(field.name);
        if (!info) {
          throw new Error(`El esquema no tiene ${model.name}.${field.name}`);
        }
        return {
          name: field.name,
          type: field.type,
          optional: info.optional,
        };
      });

    const dependsOn: string[] = [];
    for (const field of model.fields) {
      if (field.kind !== 'object') continue;
      const info = byName.get(field.name);
      if (info?.owner) dependsOn.push(field.type);
      const opposite = parsed.get(field.type);
      if (
        info?.list &&
        opposite?.fields.some(
          (other) => other.type === model.name && other.list,
        )
      ) {
        throw new Error(
          `Relación muchos a muchos implícita sin soporte: ${model.name}.${field.name}`,
        );
      }
    }

    const idFields = source.compositeId.length
      ? source.compositeId
      : source.fields.filter((field) => field.isId).map((field) => field.name);

    return { name: model.name, fields, idFields, dependsOn };
  });
  return sortByDependencies(models);
}

export function sortByDependencies(models: BackupModel[]): BackupModel[] {
  const sorted: BackupModel[] = [];
  const done = new Set<string>();
  let pending = models;
  while (pending.length) {
    const ready = pending.filter((model) =>
      model.dependsOn.every((name) => done.has(name)),
    );
    if (!ready.length) {
      throw new Error(
        `Claves foráneas en ciclo: ${pending.map((model) => model.name).join(', ')}`,
      );
    }
    for (const model of ready) {
      sorted.push(model);
      done.add(model.name);
    }
    pending = pending.filter((model) => !done.has(model.name));
  }
  return sorted;
}

function parseSchema(schema: string): Map<string, SchemaModel> {
  // Saca comentarios sin cortar textos entre comillas como "http://".
  const clean = schema.replace(
    /("(?:\\.|[^"\\\n])*")|\/\/[^\n]*/g,
    (_match, text: string | undefined) => text ?? '',
  );
  const models = new Map<string, SchemaModel>();
  for (const [, name, body] of clean.matchAll(
    /^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm,
  )) {
    const model: SchemaModel = { fields: [], compositeId: [] };
    for (const line of body.split('\n').map((text) => text.trim())) {
      const composite = /^@@id\(\s*(?:fields:\s*)?\[([^\]]*)\]/.exec(line);
      if (composite) {
        model.compositeId = composite[1].split(',').map((part) => part.trim());
        continue;
      }
      const field = /^(\w+)\s+(\w+)(\?|\[\])?(.*)$/.exec(line);
      if (!field) continue;
      const [, fieldName, type, modifier, attributes] = field;
      model.fields.push({
        name: fieldName,
        type,
        optional: modifier === '?',
        list: modifier === '[]',
        isId: /@id\b/.test(attributes),
        owner: /@relation\([^)]*\bfields:/.test(attributes),
      });
    }
    models.set(name, model);
  }
  return models;
}
