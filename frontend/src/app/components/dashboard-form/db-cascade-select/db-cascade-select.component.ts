import {
  CdkMenu,
  CdkMenuItem,
  CdkMenuTrigger,
  MENU_STACK,
  MenuStack,
} from '@angular/cdk/menu';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  OnDestroy,
  Output,
  ViewChild,
  forwardRef,
  inject,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { BreakpointService } from '../../../core/services/breakpoint.service';
import { DbCascadeMenuAimDirective } from './db-cascade-menu-aim.directive';
import { DbCascadeStayItemDirective } from './db-cascade-stay-item.directive';
import { DbCascadeOption } from './db-cascade-select.types';

/** Igual al `max-width` del panel (22rem). */
const MAX_MIN_WIDTH_PX = 352;

/**
 * Selector con menú en cascada. Para «agregar» no guarda valor y avisa lo
 * elegido por `picked`; dentro de un formulario muestra y guarda lo elegido. Con mouse el submenú abre al costado; en celular las
 * hijas se despliegan debajo de la principal.
 */
@Component({
  selector: 'db-cascade-select',
  standalone: true,
  imports: [
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    DbCascadeMenuAimDirective,
    DbCascadeStayItemDirective,
    NgTemplateOutlet,
  ],
  templateUrl: './db-cascade-select.component.html',
  styleUrl: './db-cascade-select.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => DbCascadeSelectComponent),
      multi: true,
    },
  ],
})
export class DbCascadeSelectComponent implements ControlValueAccessor, OnDestroy {
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly breakpoint = inject(BreakpointService);
  private readonly document = inject(DOCUMENT);

  @Input() options: DbCascadeOption[] = [];
  @Input() placeholder = '';
  @Input() disabled = false;
  @Input() ariaLabel = '';
  /** Con borde, como un campo más del formulario. */
  @Input() bordered = false;
  /** Cómo se llaman las hijas, para el botón que las despliega en celular. */
  @Input() childrenLabel = 'Subcategorías';
  @Output() readonly picked = new EventEmitter<string>();

  @ViewChild(CdkMenuTrigger, { static: true })
  private rootTrigger!: CdkMenuTrigger;
  @ViewChild(CdkMenuTrigger, { static: true, read: MENU_STACK })
  private stack!: MenuStack;

  /** Modo celular; se decide al abrir. */
  inline = false;
  triggerWidth = 0;
  readonly expanded = new Set<string>();
  value = '';
  private bound = false;
  private onChange: (value: string) => void = () => {};
  private onTouched: () => void = () => {};

  /** La opción elegida; null si no hay o ya no está en la lista. */
  get selected(): DbCascadeOption | null {
    if (!this.value) return null;
    for (const option of this.options) {
      if (option.value === this.value) return option;
      const child = option.children?.find((c) => c.value === this.value);
      if (child) return child;
    }
    return null;
  }

  get triggerLabel(): string {
    const { selected } = this;
    return selected?.selectedLabel ?? selected?.label ?? this.placeholder;
  }

  /** Con lo elegido, para que el lector de pantalla no lea solo el campo. */
  get triggerAriaLabel(): string | null {
    if (!this.ariaLabel) return null;
    return this.selected
      ? `${this.ariaLabel}: ${this.triggerLabel}`
      : this.ariaLabel;
  }

  holdsSelected(option: DbCascadeOption): boolean {
    return (
      !!this.value &&
      (option.value === this.value ||
        !!option.children?.some((child) => child.value === this.value))
    );
  }

  writeValue(value: string | null): void {
    this.value = value ?? '';
    this.cdr.markForCheck();
  }

  registerOnChange(fn: (value: string) => void): void {
    this.bound = true;
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
    this.cdr.markForCheck();
  }

  ngOnDestroy(): void {
    this.unlisten();
  }

  onOpened(trigger: HTMLElement): void {
    this.inline =
      this.breakpoint.isMobile() || window.matchMedia('(hover: none)').matches;
    // Con mouse es un mínimo con tope; en celular, el ancho del campo.
    this.triggerWidth = this.inline
      ? trigger.offsetWidth
      : Math.min(trigger.offsetWidth, MAX_MIN_WIDTH_PX);
    this.expanded.clear();
    this.listen();
    if (this.value) setTimeout(() => this.showSelected());
  }

  onClosed(): void {
    this.unlisten();
    this.onTouched();
  }

  /** En una lista larga, abre a la altura de lo ya elegido. */
  private showSelected(): void {
    this.rootTrigger['overlayRef']?.overlayElement
      .querySelector('.db-cascade__item--selected')
      ?.scrollIntoView({ block: 'center' });
  }

  pick(option: DbCascadeOption): void {
    if (this.bound) {
      this.value = option.value;
      this.onChange(option.value);
    }
    this.picked.emit(option.value);
  }

  /** Principal con submenú: el clic la elige, salvo que esté deshabilitada. */
  onParentClick(option: DbCascadeOption, submenu: CdkMenuTrigger): void {
    if (option.disabled) {
      // El clic alterna el submenú; acá solo tiene que quedar abierto.
      submenu.open();
      submenu.getMenu()?.focusFirstItem('mouse');
      return;
    }
    this.pick(option);
    this.closeAll();
  }

  toggle(option: DbCascadeOption): void {
    if (!this.expanded.delete(option.value)) {
      this.expanded.add(option.value);
    }
  }

  private closeAll(): void {
    this.stack.closeAll({ focusParentTrigger: true });
  }

  /**
   * Con el menú abierto, Esc y el clic afuera se atajan antes que nadie: si
   * siguieran, cerrarían también el modal que contiene al selector.
   */
  private listen(): void {
    this.document.addEventListener('keydown', this.onKeydown, true);
    this.document.addEventListener('mousedown', this.onMousedown, true);
    this.document.addEventListener('click', this.onClick, true);
    this.document.addEventListener('scroll', this.onScroll, true);
  }

  private unlisten(): void {
    this.document.removeEventListener('keydown', this.onKeydown, true);
    this.document.removeEventListener('mousedown', this.onMousedown, true);
    this.document.removeEventListener('click', this.onClick, true);
    this.document.removeEventListener('scroll', this.onScroll, true);
  }

  private readonly onKeydown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    const deepest = this.stack.peek();
    if (this.stack.length() > 1 && deepest) {
      this.stack.close(deepest, { focusParentTrigger: true });
    } else {
      this.closeAll();
    }
  };

  private isOutside(event: Event): boolean {
    // El disparador y los paneles llevan el id de esta pila de menús.
    return !(event.target as Element).closest?.(
      `[data-cdk-menu-stack-id="${this.stack.id}"]`,
    );
  }

  /** Sin esto el foco se va, el menú se cierra y el clic llega al modal. */
  private readonly onMousedown = (event: MouseEvent): void => {
    if (this.isOutside(event)) event.preventDefault();
  };

  private readonly onClick = (event: MouseEvent): void => {
    if (!this.isOutside(event)) return;
    event.preventDefault();
    event.stopPropagation();
    this.closeAll();
  };

  /** El scroll del modal no lo sigue el overlay por sí solo. */
  private readonly onScroll = (): void => {
    // `overlayRef` es protegido en los tipos del CDK.
    this.rootTrigger['overlayRef']?.updatePosition();
  };
}
