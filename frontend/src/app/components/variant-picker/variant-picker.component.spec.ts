import { TestBed } from '@angular/core/testing';
import { VariantPickerComponent } from './variant-picker.component';

describe('VariantPickerComponent', () => {
  it('elige una opción por característica', () => {
    const fixture = TestBed.createComponent(VariantPickerComponent);
    fixture.componentRef.setInput('characteristics', [
      {
        id: 'talle',
        name: 'Talle',
        options: [
          { id: 'm', label: 'M' },
          { id: 'l', label: 'L' },
        ],
      },
    ]);
    fixture.componentRef.setInput('selection', [
      { characteristicId: 'talle', optionId: 'm' },
    ]);
    const emitted: unknown[] = [];
    fixture.componentInstance.selectionChange.subscribe((v) => emitted.push(v));
    fixture.detectChanges();

    const buttons: HTMLButtonElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('button'),
    );
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual([
      'true',
      'false',
    ]);
    buttons[1].click();
    expect(emitted).toEqual([
      [{ characteristicId: 'talle', optionId: 'l', name: 'Talle', label: 'L' }],
    ]);
  });
});
