import { Injectable, Type, inject } from '@angular/core';
import { Dialog } from '@angular/cdk/dialog';
import { Overlay } from '@angular/cdk/overlay';
import { Observable, finalize, from, of, switchMap } from 'rxjs';
import {
  ApiKeyScopeOption,
  Category,
  CreatedApiKey,
  Customer,
  ImpresoWithCost,
  Order,
  PrintJob,
  Product,
  ProductType,
  Quote,
  RetailSale,
  Supplier,
  Supply,
  SupplyCategory,
  SupplyReplacementChoice,
  SupplyShortageReport,
} from '../core/models';
import type {
  CalendarEntry,
  ChatMessage,
  LineCharacteristic,
} from '../core/models';
import type { VariantChooseDialogData } from './variant-choose-dialog.component';
import { BreakpointService } from '../core/services/breakpoint.service';
import { LayoutUiService } from '../layout/layout-ui.service';
import { formDialogConfig } from './form-dialog.config';
import { ModalSize } from './modal-size';
import type { ConfirmDialogData } from './confirm-dialog.component';
import type { ChatLinkCustomerDialogData } from './chat-link-customer-dialog.component';
import type { CharacteristicDialogData } from './characteristic-dialog.component';
import type { ProductFormPreset } from '../pages/products/product-form/product-form.view-model';
import type { WhatsAppTemplateDialogData } from './whatsapp-template-dialog.component';
import type {
  FairAmountDialogData,
  FairAmountDialogResult,
} from './fair-amount-dialog.component';
import type { FairFormDialogResult } from './fair-form-dialog.component';
import type {
  IndependentTaskDialogData,
  IndependentTaskDialogResult,
} from './independent-task-dialog.component';
import type {
  TaskDetailDialogData,
  TaskDetailDialogResult,
} from './task-detail-dialog.component';
import type { PromptDialogData } from './prompt-dialog.component';
import type {
  InvoiceMarkDialogData,
  InvoiceMarkDialogResult,
} from './invoice-mark-dialog.component';
import type {
  LossSaleDialogData,
  LossSaleDialogResult,
} from './loss-sale-dialog.component';
import type { OrderFormDialogData } from './order-form-dialog.component';
import type { QuoteDocumentExportDialogData } from './quote-document-export-dialog.component';
import type { CalendarEventDialogData } from './calendar-event-dialog.component';
import type { OrderFiltersSheetData } from './order-filters-sheet.component';
import type { OrderMobileSheetFilters } from '../shared/utils/order.helpers';
import type {
  ProductFiltersSheetData,
  ProductMobileSheetFilters,
} from './product-filters-sheet.component';
import type { QuoteFiltersSheetData } from './quote-filters-sheet.component';
import type { QuoteMobileSheetFilters } from '../shared/utils/quote.helpers';
import type {
  SaleFiltersSheetData,
  SaleMobileSheetFilters,
} from './sale-filters-sheet.component';
import type {
  CalendarFiltersSheetData,
  CalendarMobileFilter,
} from './calendar-filters-sheet.component';
import type {
  PrintJobFiltersSheetData,
  PrintJobMobileSheetFilters,
} from './print-job-filters-sheet.component';

@Injectable({ providedIn: 'root' })
export class FormDialogService {
  private readonly dialog = inject(Dialog);
  private readonly overlay = inject(Overlay);
  private readonly breakpoint = inject(BreakpointService);
  private readonly layoutUi = inject(LayoutUiService);
  /** Evita apilar varios modales de presupuesto por clicks/teclas repetidas. */
  private quoteDialogLocked = false;

  openCustomer(customer: Customer | null = null): Observable<Customer | undefined> {
    return from(import('./customer-form-dialog.component')).pipe(
      switchMap(
        ({ CustomerFormDialogComponent }): Observable<Customer | undefined> =>
          this.open(CustomerFormDialogComponent, { customer }, 'md', {
            ariaLabel: customer ? 'Editar cliente' : 'Nuevo cliente',
            // Desktop: hoja md; mobile: pantalla completa como pedido.
            panelClass: [
              'form-dialog-panel--customer',
              'form-dialog-panel--order-fullscreen',
            ],
            maxWidth: '600px',
            keepOnNavigation: true,
          }),
      ),
    );
  }

  openOrder(
    order: Order | null = null,
    options?: {
      presetCustomerId?: string;
      presetCartLines?: OrderFormDialogData['presetCartLines'];
    },
  ): Observable<Order | undefined> {
    return from(import('./order-form-dialog.component')).pipe(
      switchMap(
        ({ OrderFormDialogComponent }): Observable<Order | undefined> =>
          this.open(
            OrderFormDialogComponent,
            {
              order,
              presetCustomerId: options?.presetCustomerId,
              presetCartLines: options?.presetCartLines,
            },
            'xl',
            {
              ariaLabel: order ? 'Editar pedido' : 'Nuevo pedido',
              // Mismo ancho que presupuesto (~1120–1220). En mobile: pantalla completa.
              panelClass: [
                'form-dialog-panel--quote',
                'form-dialog-panel--order-fullscreen',
              ],
              maxWidth: '1120px',
              keepOnNavigation: true,
            },
          ),
      ),
    );
  }

  openQuote(
    quote: Quote | null = null,
    options?: { presetCustomerId?: string },
  ): Observable<Quote | undefined> {
    if (this.quoteDialogLocked) {
      return of(undefined);
    }
    this.quoteDialogLocked = true;
    return from(import('./quote-form-dialog.component')).pipe(
      switchMap(
        ({ QuoteFormDialogComponent }): Observable<Quote | undefined> =>
          this.open<
            { quote: Quote | null; presetCustomerId?: string },
            Quote
          >(
            QuoteFormDialogComponent,
            {
              quote,
              presetCustomerId: options?.presetCustomerId,
            },
            'xl',
            {
              ariaLabel: quote ? 'Editar presupuesto' : 'Nuevo presupuesto',
              // Mismo ancho desktop; en mobile: pantalla completa como el pedido.
              panelClass: [
                'form-dialog-panel--quote',
                'form-dialog-panel--order-fullscreen',
              ],
              maxWidth: '1120px',
              keepOnNavigation: true,
            },
          ),
      ),
      finalize(() => {
        this.quoteDialogLocked = false;
      }),
    );
  }

  openQuoteDocumentExport(
    quote: Quote,
    comparative = false,
  ): Observable<void | undefined> {
    return from(import('./quote-document-export-dialog.component')).pipe(
      switchMap(
        ({
          QuoteDocumentExportDialogComponent,
        }): Observable<void | undefined> =>
          this.open<QuoteDocumentExportDialogData, void>(
            QuoteDocumentExportDialogComponent,
            { quote, comparative },
            'sm',
            {
              ariaLabel: comparative
                ? 'Generar presupuesto comparativo'
                : 'Generar presupuesto',
            },
          ),
      ),
    );
  }

  openCalendarEvent(
    data: CalendarEventDialogData = {},
  ): Observable<CalendarEntry | undefined> {
    return from(import('./calendar-event-dialog.component')).pipe(
      switchMap(
        ({
          CalendarEventDialogComponent,
        }): Observable<CalendarEntry | undefined> =>
          this.open<CalendarEventDialogData, CalendarEntry>(
            CalendarEventDialogComponent,
            data,
            'md',
            {
              ariaLabel: data.entry
                ? 'Editar evento de calendario'
                : 'Nuevo evento de calendario',
              maxWidth: '620px',
            },
          ),
      ),
    );
  }

  /**
   * Alta de producto en ventana, solo para quien necesita recibirlo sin salir de
   * su formulario. El resto navega a `productos/nuevo`.
   */
  openProduct(
    preset: ProductFormPreset | null = null,
  ): Observable<Product | undefined> {
    return from(
      import('./product-form-dialog/product-form-dialog.component'),
    ).pipe(
      switchMap(
        ({ ProductFormDialogComponent }): Observable<Product | undefined> =>
          this.open(ProductFormDialogComponent, { preset }, 'xl', {
            ariaLabel: 'Nuevo producto',
            // Mobile: pantalla completa como pedido.
            panelClass: [
              'form-dialog-panel--order-fullscreen',
              'form-dialog-panel--product',
            ],
            keepOnNavigation: true,
          }),
      ),
    );
  }

  openSale(sale: RetailSale | null = null): Observable<RetailSale | undefined> {
    // Import dinámico para evitar ciclo FormDialogService → SaleFormDialog → SaleForm → FormDialogService.
    return from(import('./sale-form-dialog.component')).pipe(
      switchMap(
        ({ SaleFormDialogComponent }): Observable<RetailSale | undefined> =>
          this.open(SaleFormDialogComponent, { sale }, 'wide', {
            ariaLabel: sale ? 'Editar venta' : 'Nueva venta en mostrador',
            keepOnNavigation: true,
          }),
      ),
    );
  }

  openCategory(
    presetProductType?: ProductType,
    category: Category | null = null,
    presetParentId?: string,
  ): Observable<Category | undefined> {
    return from(
      import('./category-form-dialog/category-form-dialog.component'),
    ).pipe(
      switchMap(
        ({ CategoryFormDialogComponent }): Observable<Category | undefined> =>
          this.open(
            CategoryFormDialogComponent,
            { presetProductType, category, presetParentId },
            'md',
            { ariaLabel: category ? 'Editar categoría' : 'Nueva categoría' },
          ),
      ),
    );
  }

  openCategoryManager(): Observable<void | undefined> {
    return from(
      import('./category-manager-dialog/category-manager-dialog.component'),
    ).pipe(
      switchMap(
        ({ CategoryManagerDialogComponent }): Observable<void | undefined> =>
          this.open<null, void>(CategoryManagerDialogComponent, null, 'ml', {
            ariaLabel: 'Categorías',
          }),
      ),
    );
  }

  openSupply(
    supply: Supply | null = null,
    defaultCategory?: SupplyCategory,
  ): Observable<Supply | undefined> {
    return from(import('./supply-form-dialog.component')).pipe(
      switchMap(
        ({ SupplyFormDialogComponent }): Observable<Supply | undefined> =>
          this.open(SupplyFormDialogComponent, { supply, defaultCategory }, 'md', {
            ariaLabel: supply ? 'Editar insumo' : 'Nuevo insumo',
            keepOnNavigation: true,
          }),
      ),
    );
  }

  /** Elegir o crear una característica desde el insumo (§31). */
  openCharacteristic(
    data: CharacteristicDialogData,
  ): Observable<void | undefined> {
    return from(import('./characteristic-dialog.component')).pipe(
      switchMap(
        ({ CharacteristicDialogComponent }): Observable<void | undefined> =>
          this.open<CharacteristicDialogData, void>(
            CharacteristicDialogComponent,
            data,
            'md',
            {
              ariaLabel: data.optionFor
                ? 'Agregar opción'
                : 'Agregar característica',
            },
          ),
      ),
    );
  }

  openSupplier(
    supplier: Supplier | null = null,
  ): Observable<Supplier | undefined> {
    return from(import('./supplier-form-dialog.component')).pipe(
      switchMap(
        ({ SupplierFormDialogComponent }): Observable<Supplier | undefined> =>
          this.open(SupplierFormDialogComponent, { supplier }, 'md', {
            ariaLabel: supplier ? 'Editar proveedor' : 'Nuevo proveedor',
          }),
      ),
    );
  }

  openApiKey(
    scopeOptions: ApiKeyScopeOption[],
  ): Observable<CreatedApiKey | undefined> {
    return from(import('./api-key-form-dialog.component')).pipe(
      switchMap(
        ({ ApiKeyFormDialogComponent }): Observable<CreatedApiKey | undefined> =>
          this.open(ApiKeyFormDialogComponent, { scopeOptions }, 'md', {
            ariaLabel: 'Nueva llave',
          }),
      ),
    );
  }

  openImpreso(
    impreso: ImpresoWithCost | null = null,
  ): Observable<ImpresoWithCost | undefined> {
    return from(import('./impreso-form-dialog.component')).pipe(
      switchMap(
        ({
          ImpresoFormDialogComponent,
        }): Observable<ImpresoWithCost | undefined> =>
          this.open(ImpresoFormDialogComponent, { impreso }, 'ml', {
            ariaLabel: impreso ? 'Editar impreso' : 'Nuevo impreso',
          }),
      ),
    );
  }

  openResetDatabase(): Observable<boolean | undefined> {
    return from(import('./reset-database-dialog.component')).pipe(
      switchMap(
        ({
          ResetDatabaseDialogComponent,
        }): Observable<boolean | undefined> =>
          this.open(ResetDatabaseDialogComponent, {}, 'sm', {
            ariaLabel: 'Resetear base de datos',
          }),
      ),
    );
  }

  /** «Nueva feria» (módulo Ferias). */
  openFairForm(): Observable<FairFormDialogResult | undefined> {
    return from(import('./fair-form-dialog.component')).pipe(
      switchMap(
        ({ FairFormDialogComponent }): Observable<FairFormDialogResult | undefined> =>
          this.open(FairFormDialogComponent, null, 'md', {
            ariaLabel: 'Nueva feria',
          }),
      ),
    );
  }

  /** Fondo inicial o gasto de una feria (monto, con nombre opcional). */
  openFairAmount(
    data: FairAmountDialogData,
  ): Observable<FairAmountDialogResult | undefined> {
    return from(import('./fair-amount-dialog.component')).pipe(
      switchMap(
        ({
          FairAmountDialogComponent,
        }): Observable<FairAmountDialogResult | undefined> =>
          this.open(FairAmountDialogComponent, data, 'sm', {
            ariaLabel: data.title,
          }),
      ),
    );
  }

  /** Vincular un chat a un cliente; devuelve el id elegido. */
  openChatLinkCustomer(
    data: ChatLinkCustomerDialogData = {},
  ): Observable<string | undefined> {
    return from(import('./chat-link-customer-dialog.component')).pipe(
      switchMap(
        ({ ChatLinkCustomerDialogComponent }): Observable<string | undefined> =>
          this.open(ChatLinkCustomerDialogComponent, data, 'sm', {
            ariaLabel: 'Vincular cliente',
          }),
      ),
    );
  }

  /** Mandar una plantilla de WhatsApp; devuelve el mensaje enviado. */
  openWhatsAppTemplate(
    data: WhatsAppTemplateDialogData,
  ): Observable<ChatMessage | undefined> {
    return from(import('./whatsapp-template-dialog.component')).pipe(
      switchMap(
        ({ WhatsAppTemplateDialogComponent }): Observable<ChatMessage | undefined> =>
          this.open(WhatsAppTemplateDialogComponent, data, 'sm', {
            ariaLabel: 'Mandar plantilla de WhatsApp',
          }),
      ),
    );
  }

  openIndependentTask(
    data: IndependentTaskDialogData,
  ): Observable<IndependentTaskDialogResult | undefined> {
    return from(import('./independent-task-dialog.component')).pipe(
      switchMap(
        ({
          IndependentTaskDialogComponent,
        }): Observable<IndependentTaskDialogResult | undefined> => {
          const base = this.baseConfig('md');
          const ref = this.dialog.open(IndependentTaskDialogComponent, {
            ...base,
            ariaLabel: 'Nueva tarea',
            data,
          });
          return ref.closed as Observable<
            IndependentTaskDialogResult | undefined
          >;
        },
      ),
    );
  }

  openTaskDetail(
    job: PrintJob,
  ): Observable<TaskDetailDialogResult | undefined> {
    return from(import('./task-detail-dialog.component')).pipe(
      switchMap(
        ({
          TaskDetailDialogComponent,
        }): Observable<TaskDetailDialogResult | undefined> =>
          this.open<TaskDetailDialogData, TaskDetailDialogResult>(
            TaskDetailDialogComponent,
            { job },
            'lg',
            {
              ariaLabel: 'Detalle de tarea',
              maxWidth: '860px',
              pinnedTop: '8vh',
            },
          ),
      ),
    );
  }

  openPrompt(data: PromptDialogData): Observable<string | undefined> {
    return from(import('./prompt-dialog.component')).pipe(
      switchMap(
        ({ PromptDialogComponent }): Observable<string | undefined> => {
          const base = this.baseConfig('sm');
          const ref = this.dialog.open(PromptDialogComponent, {
            ...base,
            ariaLabel: data.title,
            data,
          });
          return ref.closed as Observable<string | undefined>;
        },
      ),
    );
  }

  /** Marcar una venta como facturada (factura C manual, §29.4). */
  openInvoiceMark(
    data: InvoiceMarkDialogData,
  ): Observable<InvoiceMarkDialogResult | undefined> {
    return from(import('./invoice-mark-dialog.component')).pipe(
      switchMap(
        ({
          InvoiceMarkDialogComponent,
        }): Observable<InvoiceMarkDialogResult | undefined> => {
          const base = this.baseConfig('sm');
          const ref = this.dialog.open(InvoiceMarkDialogComponent, {
            ...base,
            ariaLabel: 'Marcar facturada',
            data,
          });
          return ref.closed as Observable<InvoiceMarkDialogResult | undefined>;
        },
      ),
    );
  }

  /** Elegir talle, color, etc. de un producto. `undefined` = no sumarlo (§31). */
  openVariantChoose(
    data: VariantChooseDialogData,
  ): Observable<LineCharacteristic[] | undefined> {
    return from(import('./variant-choose-dialog.component')).pipe(
      switchMap(
        ({
          VariantChooseDialogComponent,
        }): Observable<LineCharacteristic[] | undefined> => {
          const ref = this.dialog.open(VariantChooseDialogComponent, {
            ...this.baseConfig('sm'),
            ariaLabel: `Elegir opciones de ${data.product.name}`,
            data,
          });
          return ref.closed as Observable<LineCharacteristic[] | undefined>;
        },
      ),
    );
  }

  /** Venta a pérdida: pide el motivo. `undefined` = volver a editar. */
  openLossSale(
    data: LossSaleDialogData,
  ): Observable<LossSaleDialogResult | undefined> {
    return from(import('./loss-sale-dialog.component')).pipe(
      switchMap(
        ({
          LossSaleDialogComponent,
        }): Observable<LossSaleDialogResult | undefined> => {
          const base = this.baseConfig('sm');
          const ref = this.dialog.open(LossSaleDialogComponent, {
            ...base,
            ariaLabel: 'Estás vendiendo a pérdida',
            data,
          });
          return ref.closed as Observable<LossSaleDialogResult | undefined>;
        },
      ),
    );
  }

  openSupplyReplacement(
    data: SupplyShortageReport,
  ): Observable<SupplyReplacementChoice[] | undefined> {
    return from(import('./supply-replacement-dialog.component')).pipe(
      switchMap(
        ({
          SupplyReplacementDialogComponent,
        }): Observable<SupplyReplacementChoice[] | undefined> => {
          const base = this.baseConfig('md');
          const ref = this.dialog.open(SupplyReplacementDialogComponent, {
            ...base,
            ariaLabel: 'Insumos insuficientes',
            data,
          });
          return ref.closed as Observable<SupplyReplacementChoice[] | undefined>;
        },
      ),
    );
  }

  /**
   * `keepOnNavigation`: para confirmaciones que abre un guard al volver con el
   * historial; si no, el diálogo se cierra con esa misma navegación.
   */
  openConfirm(
    data: ConfirmDialogData,
    options: { keepOnNavigation?: boolean } = {},
  ): Observable<boolean> {
    return from(import('./confirm-dialog.component')).pipe(
      switchMap(({ ConfirmDialogComponent }): Observable<boolean> => {
        const base = this.baseConfig('sm');
        const ref = this.dialog.open(ConfirmDialogComponent, {
          ...base,
          ariaLabel: data.title,
          data,
          ...(options.keepOnNavigation ? { closeOnNavigation: false } : {}),
        });
        return ref.closed as Observable<boolean>;
      }),
    );
  }

  openOrderFilters(
    data: OrderFiltersSheetData,
  ): Observable<OrderMobileSheetFilters | undefined> {
    return from(import('./order-filters-sheet.component')).pipe(
      switchMap(
        ({
          OrderFiltersSheetComponent,
        }): Observable<OrderMobileSheetFilters | undefined> =>
          this.open<OrderFiltersSheetData, OrderMobileSheetFilters>(
            OrderFiltersSheetComponent,
            data,
            'md',
            { ariaLabel: 'Filtrar pedidos' },
          ),
      ),
    );
  }

  openProductFilters(
    data: ProductFiltersSheetData,
  ): Observable<ProductMobileSheetFilters | undefined> {
    return from(import('./product-filters-sheet.component')).pipe(
      switchMap(
        ({
          ProductFiltersSheetComponent,
        }): Observable<ProductMobileSheetFilters | undefined> =>
          this.open<ProductFiltersSheetData, ProductMobileSheetFilters>(
            ProductFiltersSheetComponent,
            data,
            'md',
            { ariaLabel: 'Tipo y categoría' },
          ),
      ),
    );
  }

  openQuoteFilters(
    data: QuoteFiltersSheetData,
  ): Observable<QuoteMobileSheetFilters | undefined> {
    return from(import('./quote-filters-sheet.component')).pipe(
      switchMap(
        ({
          QuoteFiltersSheetComponent,
        }): Observable<QuoteMobileSheetFilters | undefined> =>
          this.open<QuoteFiltersSheetData, QuoteMobileSheetFilters>(
            QuoteFiltersSheetComponent,
            data,
            'md',
            { ariaLabel: 'Filtrar presupuestos' },
          ),
      ),
    );
  }

  openSaleFilters(
    data: SaleFiltersSheetData,
  ): Observable<SaleMobileSheetFilters | undefined> {
    return from(import('./sale-filters-sheet.component')).pipe(
      switchMap(
        ({
          SaleFiltersSheetComponent,
        }): Observable<SaleMobileSheetFilters | undefined> =>
          this.open<SaleFiltersSheetData, SaleMobileSheetFilters>(
            SaleFiltersSheetComponent,
            data,
            'md',
            { ariaLabel: 'Filtrar ventas' },
          ),
      ),
    );
  }

  openCalendarFilters(
    data: CalendarFiltersSheetData,
  ): Observable<CalendarMobileFilter | undefined> {
    return from(import('./calendar-filters-sheet.component')).pipe(
      switchMap(
        ({
          CalendarFiltersSheetComponent,
        }): Observable<CalendarMobileFilter | undefined> =>
          this.open<CalendarFiltersSheetData, CalendarMobileFilter>(
            CalendarFiltersSheetComponent,
            data,
            'md',
            { ariaLabel: 'Filtrar calendario' },
          ),
      ),
    );
  }

  openPrintJobFilters(
    data: PrintJobFiltersSheetData,
  ): Observable<PrintJobMobileSheetFilters | undefined> {
    return from(import('./print-job-filters-sheet.component')).pipe(
      switchMap(
        ({
          PrintJobFiltersSheetComponent,
        }): Observable<PrintJobMobileSheetFilters | undefined> =>
          this.open<PrintJobFiltersSheetData, PrintJobMobileSheetFilters>(
            PrintJobFiltersSheetComponent,
            data,
            'md',
            { ariaLabel: 'Filtrar cola' },
          ),
      ),
    );
  }

  /**
   * Precarga en idle los diálogos más usados (sin abrirlos).
   * Así el primer toque no espera el `import()` dinámico.
   */
  prefetchCommon(): void {
    void import('./order-form-dialog.component').catch(() => undefined);
    void import('./confirm-dialog.component').catch(() => undefined);
    void import('./customer-form-dialog.component').catch(() => undefined);
    void import('./quote-form-dialog.component').catch(() => undefined);
  }

  private baseConfig(size: ModalSize) {
    return formDialogConfig(size, {
      isMobile: this.breakpoint.isMobile(),
      overlay: this.overlay,
    });
  }

  private open<TData, TResult>(
    component: Type<unknown>,
    data: TData,
    size: ModalSize,
    overrides: {
      ariaLabel: string;
      panelClass?: string[];
      maxWidth?: string;
      /** Desktop: ancla el cuadro arriba con altura fija (X y footer no se mueven). */
      pinnedTop?: string;
      /** El diálogo no se cierra solo al navegar: lo decide un guard de ruta. */
      keepOnNavigation?: boolean;
    },
  ): Observable<TResult | undefined> {
    const base = this.baseConfig(size);
    const isMobile = this.breakpoint.isMobile();
    if (isMobile) {
      this.layoutUi.pushOverlay();
    }
    const pinned = !isMobile && overrides.pinnedTop;
    const ref = this.dialog.open(component, {
      ...base,
      panelClass: [
        ...base.panelClass,
        ...(overrides.panelClass ?? []),
        ...(pinned ? ['form-dialog-panel--pinned'] : []),
      ],
      ...(pinned
        ? {
            positionStrategy: this.overlay
              .position()
              .global()
              .centerHorizontally()
              .top(pinned),
            height: `calc(100vh - 2 * ${pinned})`,
            maxHeight: `calc(100vh - 2 * ${pinned})`,
          }
        : {}),
      maxWidth: isMobile ? '100%' : (overrides.maxWidth ?? base.maxWidth),
      ariaLabel: overrides.ariaLabel,
      data,
      ...(overrides.keepOnNavigation ? { closeOnNavigation: false } : {}),
    });
    return (ref.closed as Observable<TResult | undefined>).pipe(
      finalize(() => {
        if (isMobile) {
          this.layoutUi.popOverlay();
        }
      }),
    );
  }
}
