import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { EstampadoSupplyLine, Supply } from '../../../core/models';
import { SuppliesService } from '../../../core/services/settings.service';
import { SupplyLineListComponent } from './supply-line-list.component';

const supply = (id: string, size: string | null, quantity: number) =>
  ({
    id,
    name: size ? 'Remera spum' : 'Tinta',
    category: 'estampado',
    unit: 'unidades',
    quantity,
    unitPrice: 100,
    characteristicsLabel: size?.toUpperCase(),
    characteristics: size
      ? [{ characteristicId: 'talle', optionId: size }]
      : undefined,
  }) as unknown as Supply;

describe('SupplyLineListComponent: «todos los talles» (§31)', () => {
  const families = {
    characteristics: [
      {
        id: 'talle',
        name: 'Talle',
        options: [
          { id: 'm', label: 'M' },
          { id: 'xxl', label: 'XXL' },
        ],
        forProducts: true,
        chosenOnSale: true,
      } as never,
    ],
    color: true,
  };
  const line = (supplyId: string, fixed?: boolean): EstampadoSupplyLine => ({
    id: 'l1',
    supplyId,
    quantity: 1,
    ...(fixed ? { fixed } : {}),
  });

  function setup(withFamilies = true) {
    TestBed.configureTestingModule({
      imports: [SupplyLineListComponent],
      providers: [
        {
          provide: SuppliesService,
          useValue: {
            watchSupplies: () =>
              of([
                supply('m', 'm', 5),
                supply('xxl', 'xxl', 7),
                supply('tinta', null, 3),
              ]),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(SupplyLineListComponent);
    const list = fixture.componentInstance;
    list.families = withFamilies ? families : null;
    fixture.detectChanges();
    const field = list.supplyConfig.fields[0] as unknown as {
      optionsFn: (
        item: EstampadoSupplyLine,
        items: EstampadoSupplyLine[],
      ) => { value: string; label: string }[];
    };
    return { list, options: (item: EstampadoSupplyLine) => field.optionsFn(item, [item]) };
  }

  it('ofrece primero la familia con el stock sumado y después cada talle', () => {
    const options = setup().options(line('xxl'));
    expect(options[0].value).toBe('xxl');
    expect(options[0].label).toContain('Remera spum · todos los talles · 12');
    expect(options.slice(1).map((item) => item.value)).toEqual([
      'm|solo',
      'xxl|solo',
      'tinta',
    ]);
    expect(options[2].label).toContain('Remera spum · solo XXL · 7');
  });

  it('fuera de un producto con características lista cada insumo', () => {
    expect(
      setup(false)
        .options(line('m'))
        .map((item) => item.value),
    ).toEqual(['m', 'xxl', 'tinta']);
  });

  it('lee y devuelve si es «solo» ese talle', () => {
    const { list } = setup();
    const saved: EstampadoSupplyLine[][] = [];
    list.registerOnChange((value) => saved.push(value));
    list.writeValue([line('xxl', true)]);
    expect(list.initialValue?.[0].supplyId).toBe('xxl|solo');
    list.onListChange([line('xxl|solo')]);
    list.onListChange([line('xxl')]);
    expect(saved).toEqual([[line('xxl', true)], [line('xxl')]]);
  });
});
