import type { Menu } from '@angular/cdk/menu';
import { TestBed } from '@angular/core/testing';
import {
  AIM_IDLE_MS,
  DbCascadeMenuAimDirective,
} from './db-cascade-menu-aim.directive';

describe('DbCascadeMenuAimDirective', () => {
  let aim: DbCascadeMenuAimDirective;
  let menu: HTMLElement;
  let submenu: HTMLElement;
  let toggled: string[];

  const box = (css: string, parent: HTMLElement): HTMLElement => {
    const el = document.createElement('div');
    el.style.cssText = `position:fixed;z-index:9999;${css}`;
    parent.appendChild(el);
    return el;
  };
  const move = (x: number, y: number): void => {
    (document.elementFromPoint(x, y) ?? document.body).dispatchEvent(
      new MouseEvent('mousemove', { clientX: x, clientY: y, bubbles: true }),
    );
  };
  /** Como el CDK: `mouseenter` llega antes que el `mousemove` del punto. */
  const enter = (name: string, x: number, y: number): void => {
    aim.toggle(() => toggled.push(name));
    move(x, y);
  };

  beforeEach(() => {
    jasmine.clock().install();
    TestBed.configureTestingModule({ providers: [DbCascadeMenuAimDirective] });
    aim = TestBed.inject(DbCascadeMenuAimDirective);
    menu = box('left:0;top:0;width:300px;height:200px', document.body);
    const row = box('left:0;top:40px;width:300px;height:40px', menu);
    row.setAttribute('aria-expanded', 'true');
    row.setAttribute('aria-controls', 'sub-test');
    submenu = box('left:300px;top:40px;width:200px;height:150px', document.body);
    submenu.id = 'sub-test';
    aim.initialize({ nativeElement: menu } as Menu);
    toggled = [];
    move(100, 75);
  });

  afterEach(() => {
    aim.ngOnDestroy();
    menu.remove();
    submenu.remove();
    jasmine.clock().uninstall();
  });

  it('la diagonal hacia el submenú no lo cambia, tarde lo que tarde', () => {
    enter('b', 130, 85);
    for (let i = 1; i <= 8; i++) {
      jasmine.clock().tick(AIM_IDLE_MS - 50);
      move(130 + i * 20, 85 + i * 7);
    }
    move(320, 150);
    jasmine.clock().tick(AIM_IDLE_MS * 2);

    expect(toggled).toEqual([]);
  });

  it('bajar derecho cambia al instante', () => {
    enter('b', 100, 90);
    expect(toggled).toEqual(['b']);
  });

  it('bajar derecho cambia aunque el borde del renglón sea fraccionario', () => {
    const row = menu.firstElementChild as HTMLElement;
    row.style.height = '39.6px';
    const next = box('left:0;top:79.6px;width:300px;height:40px', menu);
    enter('b', 100, 80);

    expect(document.elementFromPoint(100, 80)).toBe(next);
    move(100, 85);
    expect(toggled).toEqual(['b']);
  });

  it('retroceder cambia al instante', () => {
    enter('b', 180, 95);
    move(160, 93);
    expect(toggled).toEqual(['b']);
  });

  it('quieto sobre un renglón cambia al último señalado', () => {
    enter('b', 140, 85);
    enter('c', 200, 125);
    jasmine.clock().tick(AIM_IDLE_MS - 1);
    expect(toggled).toEqual([]);
    jasmine.clock().tick(1);
    expect(toggled).toEqual(['c']);
  });

  it('salir del menú o volver al dueño descarta lo pendiente', () => {
    enter('b', 140, 85);
    move(20, 400);
    move(100, 75);
    enter('c', 140, 85);
    move(140, 70);
    jasmine.clock().tick(AIM_IDLE_MS * 2);

    expect(toggled).toEqual([]);
  });

  it('sin submenú abierto cambia al instante', () => {
    menu.firstElementChild!.setAttribute('aria-expanded', 'false');
    aim.toggle(() => toggled.push('b'));
    expect(toggled).toEqual(['b']);
  });
});
