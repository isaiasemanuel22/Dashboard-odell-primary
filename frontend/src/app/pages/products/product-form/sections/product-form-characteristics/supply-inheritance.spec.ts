import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import {
  Characteristic,
  EstampadoSupplyLine,
  Product,
  ProductCharacteristic,
  ProductType,
  Supply,
} from '../../../../../core/models';
import { SuppliesService } from '../../../../../core/services/settings.service';
import { FormDialogService } from '../../../../../modals/form-dialog.service';
import { SettingsFacade } from '../../../../../store/settings/settings.facade';
import {
  ProductFormGroup,
  ProductFormStateManagerService,
} from '../../services/product-form-state-manager.service';
import { ProductFormCharacteristicsComponent } from './product-form-characteristics.component';
import { variantPayload } from './product-form-characteristics.util';

const characteristic = (
  id: string,
  name: string,
  labels: string[],
): Characteristic => ({
  id,
  name,
  options: labels.map((label) => ({ id: label.toLowerCase(), label })),
  forSupplies: true,
  forProducts: true,
  chosenOnSale: true,
  createdAt: '',
  usedOptionIds: [],
  suppliesCount: 0,
  productsCount: 0,
});

const catalog = [characteristic('talle', 'Talle', ['S', 'M', 'L', 'XL'])];
const colors = [
  { id: 'negro', name: 'Negro', hex: '#000000' },
  { id: 'blanco', name: 'Blanco', hex: '#ffffff' },
];

const supply = (
  id: string,
  name: string,
  talle?: string,
  quantity = 5,
): Supply =>
  ({
    id,
    name,
    category: 'estampado',
    unit: 'u',
    quantity,
    colorId: 'negro',
    characteristics: talle
      ? [{ characteristicId: 'talle', optionId: talle }]
      : undefined,
  }) as unknown as Supply;

const supplies = [
  supply('remera-s', 'Remera lisa', 's', 0),
  supply('remera-xl', 'Remera lisa', 'xl', 5),
  supply('buzo-m', 'Buzo', 'm'),
  supply('tinta', 'Tinta'),
];

const line = (supplyId: string): EstampadoSupplyLine =>
  ({ id: supplyId, supplyId, quantity: 1 }) as EstampadoSupplyLine;

describe('Herencia del insumo en el producto (§31)', () => {
  let fixture: ComponentFixture<ProductFormCharacteristicsComponent>;
  let section: ProductFormCharacteristicsComponent;
  let form: ProductFormGroup;
  let confirmAnswer: boolean;
  let confirms: number;

  function setup(
    recipe: EstampadoSupplyLine[] = [],
    characteristics: ProductCharacteristic[] = [],
    type = ProductType.ESTAMPADO,
  ): void {
    confirmAnswer = true;
    confirms = 0;
    TestBed.configureTestingModule({
      providers: [
        {
          provide: FormDialogService,
          useValue: {
            openConfirm: () => {
              confirms++;
              return of(confirmAnswer);
            },
          },
        },
        {
          provide: SuppliesService,
          useValue: { watchSupplies: () => of(supplies) },
        },
        {
          provide: SettingsFacade,
          useValue: { watchUntilDestroyed: () => of({ colors }) },
        },
      ],
    });
    const state = new ProductFormStateManagerService();
    form = state.buildFormGroup(state.createInitialState());
    form.patchValue(
      { type, supplyLines: recipe, characteristics },
      { emitEvent: false },
    );
    fixture = TestBed.createComponent(ProductFormCharacteristicsComponent);
    section = fixture.componentInstance;
    fixture.componentRef.setInput('form', form);
    fixture.componentRef.setInput('catalog', catalog);
    fixture.detectChanges();
  }

  const choose = (...ids: string[]) =>
    form.controls.supplyLines.setValue(ids.map(line));
  const chars = () => form.controls.characteristics.value;
  const entry = (id: string) =>
    chars().find((item) => item.characteristicId === id);
  const text = (): string => {
    fixture.detectChanges();
    return fixture.nativeElement.textContent.replace(/\s+/g, ' ');
  };

  it('al elegir un insumo hereda talle y color con todo marcado', () => {
    setup();
    choose('remera-xl');

    expect(chars()).toEqual([
      {
        characteristicId: 'talle',
        optionIds: ['s', 'xl'],
        separatesStock: true,
        allOptions: true,
      },
      {
        characteristicId: 'color',
        optionIds: ['negro'],
        separatesStock: true,
        allOptions: true,
      },
    ]);
    const content = text();
    expect(content).toContain('Viene de Remera lisa');
    expect(content).not.toContain('+ Otra opción');
    expect(fixture.nativeElement.querySelector('db-color-select')).toBeNull();
  });

  it('la tinta no hereda nada y en 3D no se hereda el color', () => {
    setup();
    choose('tinta');
    expect(chars()).toEqual([]);

    TestBed.resetTestingModule();
    setup([], [], ProductType.FDM);
    choose('remera-xl');
    expect(chars().map((item) => item.characteristicId)).toEqual(['talle']);
  });

  it('respeta lo ya marcado y allOptions sigue a las marcas', () => {
    setup(
      [],
      [{ characteristicId: 'talle', optionIds: ['xl'], separatesStock: true }],
    );
    choose('remera-xl');
    expect(entry('talle')!.optionIds).toEqual(['xl']);
    expect(entry('talle')!.allOptions).toBeFalse();

    section.toggleOption('talle', 's');
    expect(entry('talle')!.allOptions).toBeTrue();
    section.toggleOption('talle', 's');
    expect(entry('talle')!.allOptions).toBeFalse();
    expect(
      variantPayload(
        { characteristics: chars(), variantStock: [], variantPrices: [] },
        catalog,
      ).characteristics[0].allOptions,
    ).toBeFalse();
  });

  it('al cambiar de insumo quita lo que ya no da nadie', () => {
    setup();
    choose('remera-xl');
    choose('tinta');

    expect(chars()).toEqual([]);
    expect(confirms).toBe(0);
  });

  it('si se pierde stock pregunta; sin confirmar queda como propia', () => {
    setup();
    choose('remera-xl');
    const cell = section.grid!.rows[0].cells[0];
    section.setQuantity(cell, 2);
    confirmAnswer = false;
    choose('tinta');

    expect(confirms).toBe(1);
    expect(entry('talle')!.optionIds).toEqual(['s', 'xl']);
    expect(entry('talle')!.allOptions).toBeFalse();
    expect(text()).not.toContain('Viene de');
  });

  it('con «solo» un talle ofrece ese; al volver a todos, todos', () => {
    setup();
    const pick = (fixed: boolean) =>
      form.controls.supplyLines.setValue([
        { ...line('remera-xl'), ...(fixed ? { fixed } : {}) },
      ]);
    pick(true);
    expect(entry('talle')?.optionIds).toEqual(['xl']);
    pick(false);
    expect(entry('talle')?.optionIds).toEqual(['s', 'xl']);

    form.controls.variantStock.setValue([
      {
        options: [
          { characteristicId: 'talle', optionId: 's' },
          { characteristicId: 'color', optionId: 'negro' },
        ],
        quantity: 2,
      },
    ]);
    confirmAnswer = false;
    pick(true);
    expect(confirms).toBe(1);
    expect(entry('talle')?.optionIds).toEqual(['s', 'xl']);
  });

  it('avisa la opción marcada que el insumo nuevo no tiene', () => {
    setup();
    choose('remera-xl');
    choose('buzo-m');

    expect(entry('talle')!.optionIds).toEqual(['s', 'xl']);
    expect(text()).toContain('El insumo no tiene XL');
    section.toggleOption('talle', 'xl');
    expect(entry('talle')!.optionIds).toEqual(['s']);
  });

  it('un producto guardado no cambia solo: ofrece «Traer del insumo»', () => {
    setup([line('remera-xl')]);
    const before = JSON.stringify(form.getRawValue());
    // Volver a emitir la misma receta tampoco hereda.
    choose('remera-xl');

    expect(chars()).toEqual([]);
    expect(JSON.stringify(form.controls.characteristics.value)).toBe('[]');
    expect(before).toContain('"characteristics":[]');
    expect(text()).toContain('Traer del insumo');

    section.inheritFromRecipe();
    expect(entry('talle')!.optionIds).toEqual(['s', 'xl']);
    expect(text()).not.toContain('Traer del insumo');
  });

  it('con otro producto cargado no hereda', () => {
    setup();
    form.patchValue(
      { supplyLines: [line('remera-xl')] },
      { emitEvent: false },
    );
    fixture.componentRef.setInput('product', { id: 'p' } as Product);
    fixture.detectChanges();
    choose('remera-xl');

    expect(chars()).toEqual([]);
  });

  it('muestra las que se pueden hacer debajo de las terminadas', () => {
    setup();
    choose('remera-xl');

    const content = text();
    expect(content).toContain('5 para hacer');
    expect(content).toContain('0 para hacer');
    expect(content).toContain('se comparten con otros productos');
    expect(form.controls.finishedStock.value).toBe(0);
  });
});
