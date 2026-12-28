import { Component } from '@angular/core';
import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { DbDurationComponent } from './db-duration.component';

@Component({
  standalone: true,
  imports: [FormsModule, DbDurationComponent],
  template: `<db-duration label="Tiempo" name="t" [(ngModel)]="hours" />`,
})
class HostComponent {
  hours: number | null = 0.45;
}

describe('DbDurationComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  const boxes = () =>
    Array.from(
      fixture.nativeElement.querySelectorAll('input'),
    ) as HTMLInputElement[];
  const shown = () => boxes().map((box) => box.value);
  const refresh = () => {
    fixture.detectChanges();
    tick();
    fixture.detectChanges();
  };
  const type = (index: number, value: string) => {
    const box = boxes()[index];
    box.focus();
    box.value = value;
    box.dispatchEvent(new Event('input'));
    refresh();
  };
  const leave = (index: number) => {
    boxes()[index].blur();
    refresh();
  };

  beforeEach(fakeAsync(() => {
    fixture = TestBed.createComponent(HostComponent);
    refresh();
  }));

  it('muestra las horas guardadas en tres cajas', () => {
    expect(shown()).toEqual(['0', '27', '00']);
    expect(boxes().map((box) => box.name)).toEqual(['t', 't-min', 't-seg']);
  });

  it('entrega horas exactas y no cambia lo que se escribe', fakeAsync(() => {
    type(1, '5');
    expect(shown()).toEqual(['0', '5', '00']);
    type(2, '1');
    expect(fixture.componentInstance.hours).toBe(301 / 3600);
    leave(2);
    expect(shown()).toEqual(['0', '05', '01']);
  }));

  it('90 minutos o 1,5 horas pasan a 1:30:00', fakeAsync(() => {
    type(1, '90');
    leave(1);
    expect(shown()).toEqual(['1', '30', '00']);
    type(1, '0');
    type(0, '1,5');
    leave(0);
    expect(shown()).toEqual(['1', '30', '00']);
    expect(fixture.componentInstance.hours).toBe(1.5);
  }));

  it('ignora letras y signos', fakeAsync(() => {
    type(0, '-2h');
    expect(boxes()[0].value).toBe('2');
  }));

  it('vacío del todo entrega null', fakeAsync(() => {
    [0, 1, 2].forEach((i) => type(i, ''));
    leave(2);
    expect(fixture.componentInstance.hours).toBeNull();
    expect(shown()).toEqual(['', '', '']);
  }));

  it('«:» pasa a la caja siguiente', () => {
    boxes()[0].focus();
    boxes()[0].dispatchEvent(new KeyboardEvent('keydown', { key: ':' }));
    expect(document.activeElement).toBe(boxes()[1]);
  });
});
