import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  OnDestroy,
  OnInit,
  Output,
  inject,
} from '@angular/core';
import { Subscription } from 'rxjs';
import {
  PhotoBackground,
  PhotoBackgroundsService,
} from '../core/services/photo-backgrounds.service';
import {
  READY_BACKGROUNDS,
  ReadyBackground,
  backgroundThumb,
} from './photo-backgrounds';
import { PhotoSettings } from './photo-settings';

/** Desplegable de «Agregar fondo»: cargar una imagen o elegir de la galería. */
@Component({
  selector: 'db-background-menu',
  standalone: true,
  templateUrl: './background-menu.component.html',
  styleUrl: './background-menu.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BackgroundMenuComponent implements OnInit, OnDestroy {
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly gallery = inject(PhotoBackgroundsService);

  @Input() current: PhotoSettings['background'] = null;
  /** Id en la galería del fondo de imagen aplicado. */
  @Input() currentSaved: string | null = null;
  @Output() upload = new EventEmitter<void>();
  @Output() pickReady = new EventEmitter<ReadyBackground>();
  @Output() pickSaved = new EventEmitter<PhotoBackground>();
  @Output() deleteSaved = new EventEmitter<PhotoBackground>();
  @Output() clear = new EventEmitter<void>();

  readonly ready = READY_BACKGROUNDS;
  items: PhotoBackground[] | null = null;
  failed = false;
  private subscription?: Subscription;
  private request?: Subscription;

  ngOnInit(): void {
    this.subscription = this.gallery.changes.subscribe((items) => {
      this.items = items;
      this.cdr.markForCheck();
    });
    this.load();
  }

  ngOnDestroy(): void {
    this.subscription?.unsubscribe();
    this.request?.unsubscribe();
  }

  load(): void {
    this.failed = false;
    this.request = this.gallery.refresh().subscribe({
      error: () => {
        this.failed = true;
        this.cdr.markForCheck();
      },
    });
  }

  thumb(item: ReadyBackground): string {
    return backgroundThumb(item.value);
  }

  isCurrent({ value }: ReadyBackground): boolean {
    return this.current?.kind === value.kind && this.current.preset === value.preset;
  }
}
