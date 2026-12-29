import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DynamicListComponent } from './dynamic-list.component';

interface Row {
  id: string;
  minutes: number | null;
}

describe('DynamicListComponent', () => {
  let fixture: ComponentFixture<DynamicListComponent<Row>>;
  let emitted: Row[] | null;

  beforeEach(() => {
    fixture = TestBed.createComponent(DynamicListComponent<Row>);
    fixture.componentRef.setInput('config', {
      legend: 'Filas',
      layout: 'table',
      fields: [
        { type: 'input', name: 'minutes', label: 'Min', inputType: 'number' },
      ],
      createItem: () => ({ id: 'nueva', minutes: null }),
    });
    fixture.componentRef.setInput('initialValue', [{ id: 'a', minutes: 1 }]);
    emitted = null;
    fixture.componentInstance.valueChange.subscribe((v) => (emitted = v));
    fixture.detectChanges();
  });

  it('tras reescribir la lista desde afuera, lo tipeado llega al modelo', async () => {
    await fixture.whenStable();
    // Misma fila (mismo id), otro contenido: rearma el FormArray.
    fixture.componentRef.setInput('initialValue', [{ id: 'a', minutes: 2 }]);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const input = fixture.nativeElement.querySelector(
      'input[type="number"]',
    ) as HTMLInputElement;
    input.value = '7';
    input.dispatchEvent(new Event('input'));

    expect(emitted?.[0].minutes).toBe(7);
  });
});
