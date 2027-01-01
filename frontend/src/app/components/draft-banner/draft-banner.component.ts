import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
} from '@angular/core';
import { DbButtonComponent } from '../db-button/db-button.component';

/** Ofrece recuperar un formulario a medio cargar (§33). */
@Component({
  selector: 'app-draft-banner',
  standalone: true,
  imports: [DbButtonComponent],
  template: `
    <section class="draft-banner" aria-label="Borrador sin terminar" role="status">
      <div class="draft-banner__text">
        <strong>{{ title }}</strong>
        @for (note of notes; track note) {
          <span>{{ note }}</span>
        }
      </div>
      <div class="draft-banner__actions">
        <db-button
          label="Descartar"
          variant="secondary"
          format="solid"
          [disabled]="busy"
          (clicked)="discard.emit()"
        />
        <db-button
          label="Recuperar"
          format="solid"
          [disabled]="busy"
          (clicked)="recover.emit()"
        />
      </div>
    </section>
  `,
  styles: [
    `
      .draft-banner {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin: 16px 24px 0;
        padding: 12px 16px;
        border: 1px solid #b9dcea;
        border-radius: 12px;
        background: #eaf6fb;
        font-size: 14px;
        color: #12263a;
      }
      .draft-banner__text {
        display: flex;
        flex: 1 1 240px;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
        overflow-wrap: anywhere;
      }
      .draft-banner__text span {
        font-size: 13px;
        color: #4a6072;
      }
      .draft-banner__actions {
        display: flex;
        gap: 8px;
      }
      @media (max-width: 768px) {
        .draft-banner {
          margin: 16px 16px 0;
        }
        .draft-banner__actions,
        .draft-banner__actions db-button {
          flex: 1 1 auto;
        }
        :host ::ng-deep .db-button {
          width: 100%;
          min-height: 44px;
        }
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DraftBannerComponent {
  @Input({ required: true }) title = '';
  @Input() notes: string[] = [];
  @Input() busy = false;
  @Output() readonly recover = new EventEmitter<void>();
  @Output() readonly discard = new EventEmitter<void>();
}
