import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import type { DbCascadeOption } from '@dashboard-form';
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
          { id: 'xxl', label: 'XXL' },
          { id: 'm', label: 'M' },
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
      cascadeFn: (
        item: EstampadoSupplyLine,
        items: EstampadoSupplyLine[],
      ) => DbCascadeOption[];
    };
    return { fixture, list, field, options: (item: EstampadoSupplyLine) => field.cascadeFn(item, [item]) };
  }

  it('ofrece la familia con el stock sumado y cada talle en su submenú', () => {
    const options = setup().options(line('xxl'));
    expect(options[0].value).toBe('xxl');
    expect(options.map((item) => item.value)).toEqual(['xxl', 'tinta']);
    expect(options[0].label).toBe('Remera spum · todos los talles');
    expect(options[0].detail).toContain('12');
    const sizes = options[0].children!;
    expect(sizes.map((item) => [item.value, item.label])).toEqual([
      ['xxl|solo', 'Solo XXL'],
      ['m|solo', 'Solo M'],
    ]);
    expect(sizes[0].selectedLabel).toContain('Remera spum · solo XXL · 7');
  });

  it('si otra línea usa todos los talles, la familia solo abre el submenú', () => {
    const { field } = setup();
    const own = { ...line(''), id: 'l2' };
    const [family] = field.cascadeFn(own, [line('m'), own]);
    expect(family.disabled).toBeTrue();
    expect(family.children!.map((item) => item.value)).toEqual(['xxl|solo']);
  });

  it('muestra el insumo elegido en el campo', () => {
    const { fixture, list } = setup();
    list.writeValue([line('xxl', true)]);
    fixture.detectChanges();
    const trigger: HTMLElement = fixture.nativeElement.querySelector(
      '.db-cascade__trigger',
    );
    expect(trigger.textContent).toContain('Remera spum · solo XXL · 7');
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
