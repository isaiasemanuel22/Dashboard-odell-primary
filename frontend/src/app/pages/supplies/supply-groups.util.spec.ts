import { Characteristic, Supply, SupplyCategory } from '../../core/models';
import {
  buildSupplyGrid,
  commonOptionLabels,
  groupSupplies,
} from './supply-groups.util';

function characteristic(
  id: string,
  name: string,
  options: string[],
): Characteristic {
  return {
    id,
    name,
    options: options.map((label) => ({ id: label, label })),
    forSupplies: true,
    forProducts: true,
    chosenOnSale: true,
    createdAt: '',
    usedOptionIds: [],
    suppliesCount: 0,
    productsCount: 0,
  };
}

const catalog = [
  characteristic('talle', 'Talle', ['S', 'M', 'L']),
  characteristic('tela', 'Tela', ['20.1', '24.1']),
];

function shirt(
  id: string,
  talle: string,
  colorId = 'negro',
  extra: Partial<Supply> = {},
): Supply {
  return {
    id,
    name: 'Remera lisa',
    category: SupplyCategory.ESTAMPADO,
    unit: 'unidad',
    quantity: 1,
    minStock: 0,
    unitPrice: 10,
    priceFromSettings: false,
    colorId,
    updatedAt: '',
    characteristics: [
      { characteristicId: 'talle', optionId: talle },
      { characteristicId: 'tela', optionId: '20.1' },
    ],
    ...extra,
  };
}

describe('groupSupplies', () => {
  it('junta por nombre normalizado, categoría, marca y unidad', () => {
    const entries = groupSupplies([
      shirt('1', 'S'),
      shirt('2', 'M', 'negro', { name: 'remera LISA' }),
    ]);
    expect(entries.length).toBe(1);
    expect(entries[0].group?.supplies.map((s) => s.id)).toEqual(['1', '2']);
  });

  it('no junta si cambia la marca o la unidad, ni uno solo', () => {
    const entries = groupSupplies([
      shirt('1', 'S'),
      shirt('2', 'M', 'negro', { brand: 'Otra' }),
      shirt('3', 'L', 'negro', { unit: 'kg' }),
    ]);
    expect(entries.map((e) => !!e.group)).toEqual([false, false, false]);
  });

  it('no junta si alguno no tiene características', () => {
    const entries = groupSupplies([
      shirt('1', 'S'),
      shirt('2', 'M', 'negro', { characteristics: [] }),
    ]);
    expect(entries.length).toBe(2);
    expect(entries.every((e) => !e.group)).toBeTrue();
  });
});

describe('buildSupplyGrid', () => {
  const color = (id: string) => id;

  it('pone en columnas la que tiene más opciones, en el orden de Ajustes', () => {
    const grid = buildSupplyGrid(
      [shirt('1', 'L'), shirt('2', 'S'), shirt('3', 'S', 'blanco')],
      catalog,
      color,
    )!;
    expect(grid.columns.map((c) => c.label)).toEqual(['S', 'L']);
    expect(grid.extraHeaders).toEqual(['Tela']);
    expect(grid.rows.map((r) => r.colorId)).toEqual(['blanco', 'negro']);
    expect(grid.rows[0].cells.map((s) => s?.id ?? null)).toEqual(['3', null]);
    expect(grid.rows[1].cells.map((s) => s?.id ?? null)).toEqual(['2', '1']);
  });

  it('devuelve null si dos caen en la misma celda', () => {
    expect(
      buildSupplyGrid([shirt('1', 'S'), shirt('2', 'S')], catalog, color),
    ).toBeNull();
  });

  it('devuelve null sin catálogo', () => {
    expect(buildSupplyGrid([shirt('1', 'S')], [], color)).toBeNull();
  });

  it('saca las opciones que comparten todos', () => {
    expect(
      commonOptionLabels([shirt('1', 'S'), shirt('2', 'M')], catalog),
    ).toEqual(['20.1']);
  });
});
