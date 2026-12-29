import { TestBed } from '@angular/core/testing';
import { Characteristic, Supply, SupplyCategory } from '../../core/models';
import { SuppliesTableComponent } from './supplies-table.component';

const talle: Characteristic = {
  id: 'talle',
  name: 'Talle',
  options: [
    { id: 's', label: 'S' },
    { id: 'm', label: 'M' },
  ],
  forSupplies: true,
  forProducts: true,
  chosenOnSale: true,
  createdAt: '',
  usedOptionIds: ['s', 'm'],
  suppliesCount: 2,
  productsCount: 0,
};

function shirt(optionId: string, quantity: number): Supply {
  return {
    id: optionId,
    name: 'Remera lisa',
    category: SupplyCategory.GENERAL,
    unit: 'unidad',
    quantity,
    minStock: 1,
    unitPrice: 100,
    priceFromSettings: false,
    updatedAt: '',
    characteristics: [{ characteristicId: 'talle', optionId }],
  };
}

describe('SuppliesTableComponent: variantes (§31)', () => {
  it('agrupa, abre el cuadro, edita desde la celda y muestra uno por uno', () => {
    const fixture = TestBed.createComponent(SuppliesTableComponent);
    fixture.componentRef.setInput('characteristics', [talle]);
    fixture.componentRef.setInput('supplies', [shirt('s', 4), shirt('m', 0)]);
    const edited: string[] = [];
    fixture.componentInstance.edit.subscribe((supply) => edited.push(supply.id));
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;

    expect(root.querySelectorAll('tbody tr').length).toBe(1);
    expect(root.textContent).toContain('2 variantes');
    expect(root.textContent).toContain('Stock bajo');

    const expand = root.querySelector<HTMLButtonElement>('.supply-expand')!;
    expect(expand.getAttribute('aria-expanded')).toBe('false');
    expand.click();
    fixture.detectChanges();
    expect(expand.getAttribute('aria-expanded')).toBe('true');

    const cells = root.querySelectorAll<HTMLButtonElement>('.supply-qty');
    expect(cells.length).toBe(2);
    expect(cells[1].classList).toContain('supply-qty--low');
    cells[1].click();
    expect(edited).toEqual(['m']);

    root.querySelector<HTMLButtonElement>('.supply-view')!.click();
    fixture.detectChanges();
    expect(root.querySelector('app-supplies-table .odl-more')).not.toBeNull();
  });
});
