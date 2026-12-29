import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { Characteristic } from '../../../../../core/models';
import { SuppliesService } from '../../../../../core/services/settings.service';
import { FormDialogService } from '../../../../../modals/form-dialog.service';
import { SettingsFacade } from '../../../../../store/settings/settings.facade';
import {
  ProductFormGroup,
  ProductFormStateManagerService,
} from '../../services/product-form-state-manager.service';
import { ProductFormVariantPricesComponent } from '../product-form-variant-prices/product-form-variant-prices.component';
import { ProductFormCharacteristicsComponent } from './product-form-characteristics.component';
import { variantPayload } from './product-form-characteristics.util';
import { supplyMatchNotes } from './supply-match-notes.util';

const characteristic = (
  id: string,
  name: string,
  labels: string[],
  chosenOnSale = true,
): Characteristic => ({
  id,
  name,
  options: labels.map((label) => ({ id: label.toLowerCase(), label })),
  forSupplies: true,
  forProducts: true,
  chosenOnSale,
  createdAt: '',
  usedOptionIds: [],
  suppliesCount: 0,
  productsCount: 0,
});

const catalog = [
  characteristic('talle', 'Talle', ['S', 'M', 'XL']),
  characteristic('tela', 'Tela', ['Peinado']),
  characteristic('club', 'Club', ['Boca'], false),
];

const colors = [
  { id: 'negro', name: 'Negro', hex: '#000000' },
  { id: 'blanco', name: 'Blanco', hex: '#ffffff' },
];

let confirmAnswer: boolean;
let confirms: number;

function setup(): void {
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
      { provide: SuppliesService, useValue: { watchSupplies: () => of([]) } },
      {
        provide: SettingsFacade,
        useValue: { watchUntilDestroyed: () => of({ colors }) },
      },
    ],
  });
}

const newForm = (): ProductFormGroup => {
  const state = new ProductFormStateManagerService();
  return state.buildFormGroup(state.createInitialState());
};

describe('Características en el formulario de producto (§31)', () => {
  let fixture: ComponentFixture<ProductFormCharacteristicsComponent>;
  let section: ProductFormCharacteristicsComponent;
  let form: ProductFormGroup;

  beforeEach(() => {
    setup();
    fixture = TestBed.createComponent(ProductFormCharacteristicsComponent);
    section = fixture.componentInstance;
    form = newForm();
    fixture.componentRef.setInput('form', form);
    fixture.componentRef.setInput('catalog', catalog);
    fixture.detectChanges();
  });

  const chars = () => form.controls.characteristics.value;
  const stock = () => form.controls.finishedStock.value;
  const load = (aria: string, quantity: number) => {
    const cell = section.grid!.rows.flatMap((row) => row.cells);
    section.setQuantity(cell.find((item) => item.aria === aria)!, quantity);
  };

  it('separan stock el color y la primera que no sea color', () => {
    section.add('color');
    section.add('club');
    section.add('talle');
    section.add('tela');

    // En el orden de Ajustes, con Color al final.
    expect(chars().map((entry) => entry.characteristicId)).toEqual([
      'talle',
      'tela',
      'club',
      'color',
    ]);
    expect(chars().map((entry) => entry.separatesStock)).toEqual([
      true,
      false,
      false,
      true,
    ]);
  });

  it('arranca sin opciones marcadas y lo pide', () => {
    section.add('talle');
    fixture.detectChanges();

    expect(chars()[0].optionIds).toEqual([]);
    expect(fixture.nativeElement.textContent).toContain(
      'Marcá al menos un talle',
    );
  });

  it('arma el cuadro y suma el stock', () => {
    section.add('talle');
    section.toggleOption('talle', 's');
    section.toggleOption('talle', 'm');
    section.add('color');
    section.pickColor('negro');

    expect(section.grid!.columns).toEqual(['S', 'M']);
    expect(section.grid!.title).toBe('Stock terminado por talle y color');
    load('Stock Negro M', 2);
    load('Stock Negro S', 1);
    expect(stock()).toBe(3);

    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('input[aria-label="Stock Negro M"]'),
    ).not.toBeNull();
  });

  it('avisa el stock sin repartir sin repartirlo', () => {
    form.controls.finishedStock.setValue(3);
    section.add('talle');
    section.toggleOption('talle', 's');

    expect(section.unassigned).toBe(3);
    expect(stock()).toBe(0);
    load('Stock S', 1);
    expect(section.unassigned).toBe(0);
    expect(stock()).toBe(1);
  });

  it('confirma antes de quitar una opción con stock', () => {
    section.add('talle');
    section.toggleOption('talle', 's');
    section.toggleOption('talle', 'm');
    load('Stock M', 2);

    confirmAnswer = false;
    section.toggleOption('talle', 'm');
    expect(confirms).toBe(1);
    expect(chars()[0].optionIds).toEqual(['s', 'm']);

    confirmAnswer = true;
    section.toggleOption('talle', 'm');
    expect(chars()[0].optionIds).toEqual(['s']);
    expect(stock()).toBe(0);
  });

  it('al quitar la única característica el total queda como stock', () => {
    section.add('talle');
    section.toggleOption('talle', 's');
    load('Stock S', 4);
    section.remove('talle');

    expect(confirms).toBe(1);
    expect(chars()).toEqual([]);
    expect(stock()).toBe(4);
  });

  it('las que solo informan no tienen «Separa stock»', () => {
    section.add('club');
    fixture.detectChanges();
    const content: string = fixture.nativeElement.textContent;

    expect(content).toContain('Solo informa');
    expect(content).not.toContain('Separa stock');
    expect(section.grid).toBeNull();
  });

  it('manda solo lo que corresponde a lo elegido', () => {
    const payload = variantPayload(
      {
        characteristics: [
          { characteristicId: 'talle', optionIds: ['s'], separatesStock: true },
          { characteristicId: 'club', optionIds: ['boca'], separatesStock: true },
        ],
        variantStock: [
          {
            options: [{ characteristicId: 'talle', optionId: 's' }],
            quantity: 2,
          },
          {
            options: [{ characteristicId: 'talle', optionId: 'm' }],
            quantity: 5,
          },
        ],
        variantPrices: [
          {
            options: [{ characteristicId: 'talle', optionIds: ['s', 'm'] }],
            price: 10,
          },
          {
            options: [{ characteristicId: 'talle', optionIds: ['xl'] }],
            price: 20,
          },
        ],
      },
      catalog,
    );

    expect(payload.characteristics[1].separatesStock).toBeFalse();
    expect(payload.variantStock.length).toBe(1);
    expect(payload.variantPrices).toEqual([
      {
        options: [{ characteristicId: 'talle', optionIds: ['s'] }],
        price: 10,
      },
    ]);
  });

  it('dice con qué se elige el insumo a descontar', () => {
    const supply = {
      id: 'sup',
      name: 'Remera lisa',
      colorId: 'negro',
      characteristics: [{ characteristicId: 'talle', optionId: 's' }],
    } as never as Parameters<typeof supplyMatchNotes>[2][number];

    expect(
      supplyMatchNotes(
        [
          { characteristicId: 'talle', optionIds: ['s'], separatesStock: true },
          { characteristicId: 'color', optionIds: ['negro'], separatesStock: true },
        ],
        [{ id: 'l', supplyId: 'sup', quantity: 1 } as never],
        [{ ...(supply as object), id: 'sup' } as never],
        catalog,
      ),
    ).toEqual([
      'Descuenta el insumo con igual talle y color que lo vendido.',
    ]);
  });
});

describe('«Otros precios» (§31)', () => {
  let fixture: ComponentFixture<ProductFormVariantPricesComponent>;
  let panel: ProductFormVariantPricesComponent;
  let form: ProductFormGroup;

  beforeEach(() => {
    setup();
    fixture = TestBed.createComponent(ProductFormVariantPricesComponent);
    panel = fixture.componentInstance;
    form = newForm();
    form.controls.characteristics.setValue([
      {
        characteristicId: 'talle',
        optionIds: ['s', 'm', 'xl'],
        separatesStock: true,
      },
    ]);
    fixture.componentRef.setInput('form', form);
    fixture.componentRef.setInput('catalog', catalog);
    fixture.detectChanges();
  });

  it('agrega, edita y quita', () => {
    panel.open(-1);
    panel.save();
    expect(panel.error).toBe('Elegí al menos una opción.');

    panel.toggle('talle', 'xl');
    panel.toggle('talle', 'm');
    panel.draftPrice = 23000;
    panel.save();

    expect(form.controls.variantPrices.value).toEqual([
      {
        options: [{ characteristicId: 'talle', optionIds: ['m', 'xl'] }],
        price: 23000,
      },
    ]);
    expect(panel.rows[0].label).toBe('Talle M y XL');

    panel.open(0);
    panel.toggle('talle', 'm');
    panel.save();
    expect(panel.rows[0].label).toBe('Talle XL');

    panel.setPrice(0, '25000');
    expect(panel.rows[0].price).toBe(25000);
    panel.remove(0);
    expect(form.controls.variantPrices.value).toEqual([]);
  });
});
