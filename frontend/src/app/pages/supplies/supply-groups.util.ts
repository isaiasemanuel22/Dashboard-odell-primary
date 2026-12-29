import { Characteristic, Supply } from '../../core/models';
import { normalizeSearchText } from '../../shared/utils/search-text.util';

export interface SupplyGroup {
  key: string;
  supplies: Supply[];
}

export type SupplyListEntry =
  | { supply: Supply; group?: undefined }
  | { supply: Supply; group: SupplyGroup };

export interface SupplyGridColumn {
  id: string;
  label: string;
}

export interface SupplyGridRow {
  key: string;
  colorId: string;
  /** Las características que no son la columna, en el orden de `extraHeaders`. */
  extras: string[];
  cells: (Supply | null)[];
}

export interface SupplyGrid {
  extraHeaders: string[];
  columns: SupplyGridColumn[];
  rows: SupplyGridRow[];
}

function groupKey(supply: Supply): string {
  return [
    normalizeSearchText(supply.name),
    supply.category,
    normalizeSearchText(supply.brand ?? ''),
    supply.unit,
  ].join('|');
}

/**
 * Junta 2 o más insumos con igual nombre, categoría, marca y unidad cuando
 * todos tienen características (§31). El grupo queda donde estaba el primero.
 */
export function groupSupplies(supplies: readonly Supply[]): SupplyListEntry[] {
  const buckets = new Map<string, Supply[]>();
  for (const supply of supplies) {
    const key = groupKey(supply);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(supply);
    else buckets.set(key, [supply]);
  }

  const entries: SupplyListEntry[] = [];
  const done = new Set<string>();
  for (const supply of supplies) {
    const key = groupKey(supply);
    const bucket = buckets.get(key)!;
    const grouped =
      bucket.length > 1 &&
      bucket.every((item) => !!item.characteristics?.length);
    if (!grouped) {
      entries.push({ supply });
    } else if (!done.has(key)) {
      done.add(key);
      entries.push({ supply, group: { key, supplies: bucket } });
    }
  }
  return entries;
}

/** Opciones que comparten todos los del grupo (ej. la tela). */
export function commonOptionLabels(
  supplies: readonly Supply[],
  catalog: readonly Characteristic[],
): string[] {
  return catalog.flatMap((characteristic) => {
    const ids = new Set(
      supplies.map((supply) => optionOf(supply, characteristic.id)),
    );
    if (ids.size !== 1) return [];
    const [id] = ids;
    const option = characteristic.options.find((item) => item.id === id);
    return option ? [option.label] : [];
  });
}

/**
 * Cuadro de un grupo: columnas = la característica con más opciones distintas;
 * filas = color + las demás. Devuelve null si no se puede armar sin perder
 * ninguno (dos en la misma celda, o uno sin la característica de las columnas).
 */
export function buildSupplyGrid(
  supplies: readonly Supply[],
  catalog: readonly Characteristic[],
  colorLabel: (colorId: string) => string,
): SupplyGrid | null {
  // En el orden de Ajustes: ante un empate gana la primera.
  const used = catalog
    .map((characteristic) => ({
      characteristic,
      ids: new Set(
        supplies
          .map((supply) => optionOf(supply, characteristic.id))
          .filter(Boolean),
      ),
    }))
    .filter((entry) => entry.ids.size > 0);
  if (!used.length) return null;

  const main = used.reduce((best, entry) =>
    entry.ids.size > best.ids.size ? entry : best,
  );
  const others = used.filter((entry) => entry !== main);
  const columns = main.characteristic.options.filter((option) =>
    main.ids.has(option.id),
  );

  const rows = new Map<string, SupplyGridRow & { order: number[] }>();
  for (const supply of supplies) {
    const column = columns.findIndex(
      (item) => item.id === optionOf(supply, main.characteristic.id),
    );
    if (column < 0) return null;

    const colorId = supply.colorId ?? '';
    const optionIds = others.map((entry) =>
      optionOf(supply, entry.characteristic.id),
    );
    const key = [colorId, ...optionIds].join('|');
    let row = rows.get(key);
    if (!row) {
      const positions = others.map((entry, index) =>
        entry.characteristic.options.findIndex(
          (item) => item.id === optionIds[index],
        ),
      );
      row = {
        key,
        colorId,
        extras: others.map(
          (entry, index) =>
            entry.characteristic.options[positions[index]]?.label ?? '—',
        ),
        cells: columns.map(() => null),
        order: positions,
      };
      rows.set(key, row);
    }
    if (row.cells[column]) return null;
    row.cells[column] = supply;
  }

  return {
    extraHeaders: others.map((entry) => entry.characteristic.name),
    columns: columns.map(({ id, label }) => ({ id, label })),
    rows: [...rows.values()]
      .sort(
        (a, b) =>
          colorLabel(a.colorId).localeCompare(colorLabel(b.colorId), 'es') ||
          a.order.reduce(
            (diff, value, index) => diff || value - b.order[index],
            0,
          ),
      )
      .map(({ key, colorId, extras, cells }) => ({
        key,
        colorId,
        extras,
        cells,
      })),
  };
}

function optionOf(supply: Supply, characteristicId: string): string {
  return (
    supply.characteristics?.find(
      (entry) => entry.characteristicId === characteristicId,
    )?.optionId ?? ''
  );
}
