import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DbInlineNumberComponent } from './db-inline-number.component';

describe('DbInlineNumberComponent', () => {
  let fixture: ComponentFixture<DbInlineNumberComponent>;
  let emitted: (number | null)[];

  beforeEach(() => {
    fixture = TestBed.createComponent(DbInlineNumberComponent);
    emitted = [];
    fixture.componentInstance.committed.subscribe((v) => emitted.push(v));
    fixture.componentRef.setInput('value', 10);
    fixture.componentRef.setInput('kind', 'money');
    fixture.componentRef.setInput('ariaLabel', 'Monto');
    fixture.detectChanges();
  });

  const input = () =>
    fixture.nativeElement.querySelector('input') as HTMLInputElement;

  function type(text: string): void {
    const el = input();
    el.focus();
    el.value = text;
    el.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function key(k: string): void {
    input().dispatchEvent(new KeyboardEvent('keydown', { key: k }));
    fixture.detectChanges();
  }

  it('confirma con Enter y parsea es-AR', () => {
    type('1.500,5');
    key('Enter');
    expect(emitted).toEqual([1500.5]);
  });

  it('Esc revierte y no emite', () => {
    type('99');
    key('Escape');
    expect(emitted).toEqual([]);
    expect(input().value).toBe('10');
  });

  it('Esc y Enter no se propagan (no cierran el modal)', () => {
    const seen: string[] = [];
    fixture.nativeElement.addEventListener('keydown', (e: KeyboardEvent) =>
      seen.push(e.key),
    );
    input().focus();
    for (const k of ['Escape', 'Enter']) {
      input().dispatchEvent(
        new KeyboardEvent('keydown', { key: k, bubbles: true }),
      );
    }
    expect(seen).toEqual([]);
  });

  it('sin cambios no emite', () => {
    input().focus();
    key('Enter');
    expect(emitted).toEqual([]);
  });

  it('vacío emite null', () => {
    type('');
    key('Enter');
    expect(emitted).toEqual([null]);
  });

  it('readonly no tiene input', () => {
    fixture.componentRef.setInput('readonly', true);
    fixture.detectChanges();
    expect(input()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('10');
  });

  it('percent muestra sufijo y un decimal', () => {
    fixture.componentRef.setInput('kind', 'percent');
    fixture.componentRef.setInput('value', 76.923);
    fixture.detectChanges();
    expect(input().value).toBe('76,9');
    expect(fixture.nativeElement.textContent).toContain('%');
  });
});
