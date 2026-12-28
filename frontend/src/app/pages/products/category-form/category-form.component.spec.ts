import { TestBed } from '@angular/core/testing';
import { ProductType } from '../../../core/models';
import { CategoryFormComponent } from './category-form.component';

describe('CategoryFormComponent', () => {
  it('Enter en el nombre guarda una sola vez y no mientras está guardando', async () => {
    const fixture = TestBed.createComponent(CategoryFormComponent);
    fixture.componentRef.setInput('presetProductType', ProductType.FDM);
    const save = jasmine.createSpy('save');
    fixture.componentInstance.save.subscribe(save);
    fixture.componentInstance.name = 'Mates';
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const form: HTMLFormElement = fixture.nativeElement.querySelector('form');
    const input = form.querySelector('input[name="name"], input')!;
    const enter = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    });
    input.dispatchEvent(enter);
    // El formulario no frena el envío implícito del navegador.
    expect(enter.defaultPrevented).toBeFalse();
    form.requestSubmit();
    expect(save).toHaveBeenCalledTimes(1);

    fixture.componentRef.setInput('loading', true);
    fixture.componentInstance.onSubmit();
    expect(save).toHaveBeenCalledTimes(1);
  });
});
