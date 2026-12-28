import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { CdkMenu, CdkMenuItem } from '@angular/cdk/menu';
import {
  CdkConnectedOverlay,
  CdkOverlayOrigin,
  ConnectedPosition,
} from '@angular/cdk/overlay';
import { StatusIconComponent } from '../status-icon/status-icon.component';

export interface StatusMenuOption {
  id: string;
  label: string;
  /** Aclaración bajo el nombre; en una opción bloqueada, el motivo. */
  hint?: string;
  /** Paso más común: va destacado. */
  primary?: boolean;
  danger?: boolean;
  disabled?: boolean;
}

/**
 * Etiqueta de estado que se toca para cambiarlo. La etiqueta va como contenido;
 * sin opciones queda solo la etiqueta.
 */
@Component({
  selector: 'app-status-menu',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    CdkConnectedOverlay,
    CdkOverlayOrigin,
    CdkMenu,
    CdkMenuItem,
    StatusIconComponent,
  ],
  templateUrl: './status-menu.component.html',
  styleUrl: './status-menu.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatusMenuComponent {
  readonly options = input.required<StatusMenuOption[]>();
  /** Estado actual, para el nombre accesible del botón. */
  readonly statusLabel = input.required<string>();
  readonly busy = input(false);
  readonly selected = output<string>();

  protected readonly open = signal(false);
  private readonly trigger =
    viewChild<ElementRef<HTMLButtonElement>>('trigger');
  private readonly menu = viewChild(CdkMenu);

  protected readonly positions: ConnectedPosition[] = [
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 6 },
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 6 },
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -6 },
    { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -6 },
  ];

  protected toggle(event: Event): void {
    event.stopPropagation();
    if (this.busy()) return;
    this.open.update((open) => !open);
  }

  protected onAttach(): void {
    // La lista recién existe cuando el overlay termina de dibujarse.
    setTimeout(() => this.menu()?.focusFirstItem('keyboard'));
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      this.close();
    }
  }

  protected close(): void {
    if (!this.open()) return;
    this.open.set(false);
    this.trigger()?.nativeElement.focus();
  }

  protected choose(option: StatusMenuOption): void {
    if (option.disabled) return;
    this.close();
    this.selected.emit(option.id);
  }
}
