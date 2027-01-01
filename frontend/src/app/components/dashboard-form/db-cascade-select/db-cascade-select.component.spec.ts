import { Dialog } from '@angular/cdk/dialog';
import { OverlayContainer } from '@angular/cdk/overlay';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BreakpointService } from '../../../core/services/breakpoint.service';
import { DbCascadeSelectComponent } from './db-cascade-select.component';

describe('DbCascadeSelectComponent', () => {
  const isMobile = signal(false);
  let fixture: ComponentFixture<DbCascadeSelectComponent>;
  let overlay: HTMLElement;
  let picked: string[];
  /** Lo que llega a `body`, donde escucha el modal del CDK. */
  let leaked: string[];

  const spy = (event: Event): void => {
    leaked.push(event.type);
  };

  const trigger = (): HTMLButtonElement =>
    fixture.nativeElement.querySelector('button');
  const item = (value: string): HTMLButtonElement | null =>
    overlay.querySelector(`[data-value="${value}"]`);
  const panels = (): number =>
    overlay.querySelectorAll('.db-cascade__panel').length;

  const click = (el: HTMLElement): void => {
    el.click();
    fixture.detectChanges();
  };
  const key = (name: string, keyCode: number): void => {
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: name, keyCode, bubbles: true }),
    );
    fixture.detectChanges();
  };

  beforeEach(() => {
    isMobile.set(false);
    TestBed.configureTestingModule({
      imports: [DbCascadeSelectComponent],
      providers: [{ provide: BreakpointService, useValue: { isMobile } }],
    });
    fixture = TestBed.createComponent(DbCascadeSelectComponent);
    overlay = TestBed.inject(OverlayContainer).getContainerElement();
    fixture.componentRef.setInput('placeholder', 'Agregar');
    fixture.componentRef.setInput('options', [
      { value: 'a', label: 'A', children: [{ value: 'a1', label: 'A1' }] },
      {
        value: 'b',
        label: 'B',
        disabled: true,
        children: [{ value: 'b1', label: 'B1' }],
      },
      { value: 'c', label: 'C' },
    ]);
    picked = [];
    leaked = [];
    fixture.componentInstance.picked.subscribe((v) => picked.push(v));
    document.body.appendChild(fixture.nativeElement);
    document.body.addEventListener('keydown', spy);
    document.body.addEventListener('click', spy);
    fixture.detectChanges();
  });

  afterEach(() => {
    document.body.removeEventListener('keydown', spy);
    document.body.removeEventListener('click', spy);
    fixture.nativeElement.remove();
    fixture.destroy();
  });

  it('abre la lista y marca el disparador', () => {
    click(trigger());

    expect(item('a')).not.toBeNull();
    expect(item('a1')).toBeNull();
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    expect(trigger().getAttribute('aria-haspopup')).toBe('menu');
  });

  it('elige una principal sin hijas y cierra', () => {
    click(trigger());
    click(item('c')!);

    expect(picked).toEqual(['c']);
    expect(panels()).toBe(0);
  });

  it('el clic en una principal con hijas la elige', () => {
    click(trigger());
    click(item('a')!);

    expect(picked).toEqual(['a']);
    expect(panels()).toBe(0);
    expect(document.activeElement).toBe(trigger());
  });

  it('flecha derecha abre el submenú y se elige la hija', () => {
    click(trigger());
    item('a')!.focus();
    key('ArrowRight', 39);

    expect(document.activeElement).toBe(item('a1'));
    click(item('a1')!);
    expect(picked).toEqual(['a1']);
    expect(panels()).toBe(0);
  });

  it('señalar una principal abre su submenú', () => {
    click(trigger());
    item('a')!.dispatchEvent(new MouseEvent('mouseenter'));
    fixture.detectChanges();

    expect(item('a1')).not.toBeNull();
  });

  it('una principal deshabilitada no se elige: deja abierto el submenú', () => {
    click(trigger());
    click(item('b')!);
    expect(item('b1')).not.toBeNull();

    click(item('b')!);
    expect(item('b1')).not.toBeNull();
    expect(picked).toEqual([]);
  });

  it('Esc cierra de a un nivel, sin llegar al modal, y devuelve el foco', () => {
    click(trigger());
    item('a')!.focus();
    key('ArrowRight', 39);
    leaked = [];

    key('Escape', 27);
    expect(panels()).toBe(1);
    expect(document.activeElement).toBe(item('a'));

    key('Escape', 27);
    expect(panels()).toBe(0);
    expect(document.activeElement).toBe(trigger());
    expect(leaked).toEqual([]);
  });

  it('el clic afuera cierra solo el menú', () => {
    click(trigger());
    leaked = [];

    const outside = document.createElement('div');
    document.body.appendChild(outside);
    click(outside);
    outside.remove();

    expect(panels()).toBe(0);
    expect(leaked).toEqual([]);
  });

  it('dentro de un modal se ve encima y Esc o tocar afuera no lo cierran', () => {
    const ref = TestBed.inject(Dialog).open(DbCascadeSelectComponent, {
      disableClose: true,
    });
    let dismissed = 0;
    ref.keydownEvents.subscribe(() => dismissed++);
    ref.backdropClick.subscribe(() => dismissed++);
    const inside = ref.componentRef!;
    inside.setInput('options', [{ value: 'x', label: 'X' }]);
    inside.changeDetectorRef.detectChanges();
    const open = (): void => {
      click(overlay.querySelector('.db-cascade__trigger') as HTMLElement);
    };

    open();
    const box = item('x')!.getBoundingClientRect();
    expect(
      document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2),
    ).toBe(item('x'));

    key('Escape', 27);
    expect(panels()).toBe(0);
    open();
    click(overlay.querySelector('.cdk-overlay-backdrop') as HTMLElement);
    expect(panels()).toBe(0);
    expect(dismissed).toBe(0);
    ref.close();
  });

  it('en un formulario guarda lo elegido y lo muestra', () => {
    const saved: string[] = [];
    const { componentInstance: select } = fixture;
    select.registerOnChange((value) => saved.push(value));
    select.writeValue('a1');
    fixture.detectChanges();
    expect(trigger().textContent).toContain('A1');

    click(trigger());
    expect(item('a')!.classList).toContain('db-cascade__item--selected');
    click(item('c')!);
    expect(saved).toEqual(['c']);
    expect(trigger().textContent).toContain('C');

    select.setDisabledState(true);
    fixture.detectChanges();
    expect(trigger().disabled).toBeTrue();
  });

  it('en celular la flechita despliega las hijas debajo', () => {
    isMobile.set(true);
    click(trigger());
    const toggle = (): HTMLButtonElement =>
      overlay.querySelector('.db-cascade__toggle')!;
    expect(toggle().getAttribute('aria-expanded')).toBe('false');

    click(toggle());
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect(item('a1')).not.toBeNull();
    expect(panels()).toBe(1);

    click(item('a1')!);
    expect(picked).toEqual(['a1']);
    expect(panels()).toBe(0);
  });

  it('en celular el nombre deshabilitado despliega y el habilitado elige', () => {
    isMobile.set(true);
    click(trigger());

    click(item('b')!);
    expect(item('b1')).not.toBeNull();
    expect(picked).toEqual([]);

    click(item('a')!);
    expect(picked).toEqual(['a']);
    expect(panels()).toBe(0);
  });
});
