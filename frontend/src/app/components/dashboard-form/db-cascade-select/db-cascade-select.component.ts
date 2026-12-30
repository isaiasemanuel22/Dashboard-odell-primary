import {
  CdkMenu,
  CdkMenuItem,
  CdkMenuTrigger,
  MENU_STACK,
  MenuStack,
} from '@angular/cdk/menu';
import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnDestroy,
  Output,
  ViewChild,
  inject,
} from '@angular/core';
import { BreakpointService } from '../../../core/services/breakpoint.service';
import { DbCascadeMenuAimDirective } from './db-cascade-menu-aim.directive';
import { DbCascadeStayItemDirective } from './db-cascade-stay-item.directive';
import { DbCascadeOption } from './db-cascade-select.types';

/** Igual al `max-width` del panel (22rem). */
const MAX_MIN_WIDTH_PX = 352;

/**
 * Selector para «agregar» con menú en cascada: no guarda valor, avisa lo
 * elegido por `picked`. Con mouse el submenú abre al costado; en celular las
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
  ],
  templateUrl: './db-cascade-select.component.html',
  styleUrl: './db-cascade-select.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DbCascadeSelectComponent implements OnDestroy {
  private readonly breakpoint = inject(BreakpointService);
  private readonly document = inject(DOCUMENT);

  @Input() options: DbCascadeOption[] = [];
  @Input() placeholder = '';
  @Input() disabled = false;
  @Input() ariaLabel = '';
  @Output() readonly picked = new EventEmitter<string>();

  @ViewChild(CdkMenuTrigger, { static: true })
  private rootTrigger!: CdkMenuTrigger;
  @ViewChild(CdkMenuTrigger, { static: true, read: MENU_STACK })
  private stack!: MenuStack;

  /** Modo celular; se decide al abrir. */
  inline = false;
  triggerWidth = 0;
  readonly expanded = new Set<string>();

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
  }

  onClosed(): void {
    this.unlisten();
  }

  pick(option: DbCascadeOption): void {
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
