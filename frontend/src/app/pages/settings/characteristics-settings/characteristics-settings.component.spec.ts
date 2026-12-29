import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { Characteristic } from '../../../core/models';
import { BreakpointService } from '../../../core/services/breakpoint.service';
import { CharacteristicsService } from '../../../core/services/characteristics.service';
import { RealtimeService } from '../../../core/services/realtime.service';
import { FormDialogService } from '../../../modals/form-dialog.service';
import { SuppliesFacade } from '../../../store/supplies/supplies.facade';
import { CharacteristicsSettingsComponent } from './characteristics-settings.component';
import { moveOption, pushPendingOption } from './characteristic-draft.util';

const talle: Characteristic = {
  id: 'talle',
  name: 'Talle',
  options: [
    { id: 's', label: 'S' },
    { id: 'm', label: 'M' },
  ],
  forSupplies: true,
  forProducts: false,
  chosenOnSale: true,
  createdAt: '',
  usedOptionIds: ['s'],
  suppliesCount: 2,
  productsCount: 0,
};

describe('CharacteristicsSettingsComponent (§31)', () => {
  let service: Record<string, jasmine.Spy>;

  beforeEach(() => {
    service = {
      watch: jasmine.createSpy('watch').and.returnValue(of([talle])),
      refresh: jasmine.createSpy('refresh').and.returnValue(of([talle])),
      update: jasmine.createSpy('update').and.returnValue(of(talle)),
      create: jasmine.createSpy('create').and.returnValue(of(talle)),
      delete: jasmine.createSpy('delete').and.returnValue(of({})),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: CharacteristicsService, useValue: service },
        { provide: BreakpointService, useValue: { isMobile: () => false } },
        { provide: RealtimeService, useValue: { bindSmartReload: () => {} } },
        { provide: FormDialogService, useValue: {} },
        { provide: SuppliesFacade, useValue: { refresh: () => {} } },
      ],
    });
  });

  function create() {
    const fixture = TestBed.createComponent(CharacteristicsSettingsComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('lista las características y la fila fija de Color', () => {
    const root: HTMLElement = create().nativeElement;
    const rows = root.querySelectorAll('tbody tr');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('no se puede eliminar');
    expect(rows[1].textContent).toContain('Usa tu lista de Colores');
    expect(rows[1].querySelector('.odl-more')).toBeNull();
  });

  it('no deja quitar una opción en uso', () => {
    const fixture = create();
    fixture.componentInstance.openEditor(talle);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;

    expect(
      root.querySelector<HTMLButtonElement>('[aria-label="Quitar S"]')!.disabled,
    ).toBeTrue();
    expect(
      root.querySelector<HTMLButtonElement>('[aria-label="Quitar M"]')!.disabled,
    ).toBeFalse();
  });

  it('guarda la lista completa: orden nuevo, renombres y la opción nueva', () => {
    const component = create().componentInstance;
    component.openEditor(talle);
    const draft = component.draft!;
    moveOption(draft, 1, -1);
    draft.options[1].label = 'Small';
    draft.pending = 'XL';
    component.save();

    expect(service['update']).toHaveBeenCalledWith(
      'talle',
      jasmine.objectContaining({
        options: [
          { id: 'm', label: 'M' },
          { id: 's', label: 'Small' },
          { label: 'XL' },
        ],
      }),
    );
  });

  it('no suma dos veces la misma opción', () => {
    const component = create().componentInstance;
    component.openEditor(talle);
    component.draft!.pending = ' m ';
    pushPendingOption(component.draft!);
    expect(component.draft!.options.length).toBe(2);
  });
});
