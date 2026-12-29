import { Prisma } from '@prisma/client';

export function toInputJson(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

/** Columna Json opcional: lista vacía o ausente = NULL (undefined no la toca). */
export function jsonOrNull(value?: unknown[] | null) {
  return value?.length ? toInputJson(value) : Prisma.DbNull;
}

export function fromJson<T>(value: Prisma.JsonValue): T {
  return value as unknown as T;
}
