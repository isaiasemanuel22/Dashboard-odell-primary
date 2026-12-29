import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import {
  Characteristic,
  Supply,
  SupplyBatchPayload,
  SupplyCategory,
} from '../../../../core/models';
import { CharacteristicsService } from '../../../../core/services/characteristics.service';
import { SettingsService } from '../../../../core/services/settings.service';
import { SuppliersService } from '../../../../core/services/suppliers.service';
import { FormDialogService } from '../../../../modals/form-dialog.service';
import { SupplyFormComponent } from '../supply-form.component';
import { SupplyCharacteristicsComponent } from './supply-characteristics.component';

const talle: Characteristic = {
  id: 'talle',
  name: 'Talle',
  options: [
    { id: 's', label: 'S' },
    { id: 'm', label: 'M' },
    { id: 'l', label: 'L' },
  ],
  forSupplies: true,
  forProducts: true,
  chosenOnSale: true,
  createdAt: '',
  usedOptionIds: [],
  suppliesCount: 0,
  productsCount: 0,
};

describe('Características en el formulario de insumo (§31)', () => {
  let fixture: ComponentFixture<SupplyFormComponent>;
  let form: SupplyFormComponent;
  let saved: Partial<Supply>[];
  let batches: SupplyBatchPayload[];

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [SupplyFormComponent],
      providers: [
        { provide: FormDialogService, useValue: {} },
        { provide: SuppliersService, useValue: { list: () => of([]) } },
        {
          provide: CharacteristicsService,
          useValue: { watch: () => of([talle]), refresh: () => of([talle]) },
        },
        {
          provide: SettingsService,
          useValue: { getGeneralSettings: () => of({}) },
        },
      ],
    }).overrideComponent(SupplyFormComponent, {
      set: { template: '', imports: [] },
    });
    fixture = TestBed.createComponent(SupplyFormComponent);
    form = fixture.componentInstance;
    form.defaultCategory = SupplyCategory.GENERAL;
    saved = [];
    batches = [];
    form.save.subscribe((data) => saved.push(data));
    form.saveBatch.subscribe((data) => batches.push(data));
  });

  function start(supply: Supply | null = null): void {
    if (supply) fixture.componentRef.setInput('supply', supply);
    else form.ngOnChanges({ defaultCategory: {} as never });
    fixture.detectChanges();
    if (!supply) form.name = 'Remera lisa';
  }

  const toggle = (optionId: string) =>
    form.onOptionToggle({ characteristicId: 'talle', optionId });

  it('elige una sola opción y la manda', () => {
    start();
    form.addCharacteristic('talle');
    toggle('s');
    toggle('m');
    form.onSubmit();

    expect(saved[0].characteristics).toEqual([
      { characteristicId: 'talle', optionId: 'm' },
    ]);
  });

  it('sin opción elegida cuenta como faltante y no guarda', () => {
    start();
    form.addCharacteristic('talle');
    expect(form.submitMissing).toEqual(['talle']);

    form.onSubmit();
    expect(saved.length).toBe(0);
    expect(form.configError).toBe('Faltan: talle.');
  });

  it('sin características manda la lista vacía', () => {
    start();
    form.onSubmit();
    expect(saved[0].characteristics).toEqual([]);
  });

  it('«Cargar varios» arma un insumo por opción con su cantidad', () => {
    start();
    form.quantity = 4;
    form.addCharacteristic('talle');
    toggle('m');
    form.onMultiToggle('talle');
    toggle('s');
    expect(form.submitLabel).toBe('Crear 2 insumos');
    form.quantities['s'] = 7;
    form.onSubmit();

    expect(saved.length).toBe(0);
    expect(batches[0].base.quantity).toBeUndefined();
    expect(batches[0].base.characteristics).toBeUndefined();
    expect(batches[0].items).toEqual([
      {
        quantity: 7,
        characteristics: [{ characteristicId: 'talle', optionId: 's' }],
      },
      {
        quantity: 4,
        characteristics: [{ characteristicId: 'talle', optionId: 'm' }],
      },
    ]);

    form.onMultiToggle('talle');
    expect(form.isBatch).toBeFalse();
    // Queda la que se eligió primero, con su cantidad.
    expect(form.selection[0].optionIds).toEqual(['m']);
    expect(form.quantity).toBe(4);
  });

  it('al editar carga las del insumo y las vuelve a mandar', () => {
    start({
      id: 'x',
      name: 'Remera lisa',
      category: SupplyCategory.GENERAL,
      unit: 'unidad',
      quantity: 2,
      minStock: 0,
      unitPrice: 1,
      priceFromSettings: false,
      updatedAt: '',
      characteristics: [{ characteristicId: 'talle', optionId: 'l' }],
    });
    form.onSubmit();

    expect(saved[0].characteristics).toEqual([
      { characteristicId: 'talle', optionId: 'l' },
    ]);
  });
});

describe('SupplyCharacteristicsComponent', () => {
  function render(allowMulti: boolean): HTMLElement {
    const fixture = TestBed.createComponent(SupplyCharacteristicsComponent);
    fixture.componentRef.setInput('catalog', [talle]);
    fixture.componentRef.setInput('selection', [
      { characteristicId: 'talle', optionIds: ['m'] },
    ]);
    fixture.componentRef.setInput('allowMulti', allowMulti);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('marca la elegida con aria-pressed', () => {
    const root = render(true);
    const pressed = root.querySelectorAll('.car__op[aria-pressed="true"]');
    expect(pressed.length).toBe(1);
    expect(pressed[0].textContent?.trim()).toBe('M');
    expect(root.textContent).toContain('Cargar varios');
  });

  it('al editar no ofrece «Cargar varios»', () => {
    expect(render(false).textContent).not.toContain('Cargar varios');
  });
});
