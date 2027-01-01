import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import type { ConfirmDialogData } from '../../modals/confirm-dialog.component';
import { FormDialogService } from '../../modals/public-api';
import { TiendanubePublicationService } from './tiendanube-publication.service';
import {
  TiendanubeProductPreview,
  TiendanubePublication,
  TiendanubeService,
} from './tiendanube.service';

describe('TiendanubePublicationService', () => {
  const product = { id: 'p1', name: 'Taza' };
  let api: jasmine.SpyObj<TiendanubeService>;
  let dialogs: jasmine.SpyObj<FormDialogService>;
  let service: TiendanubePublicationService;

  const row = (published: boolean): TiendanubePublication => ({
    productId: 'p1',
    storeProductId: 10,
    published,
  });

  const preview = (
    partial: Partial<TiendanubeProductPreview> = {},
  ): TiendanubeProductPreview => ({
    inStore: false,
    published: null,
    blockedReason: null,
    warnings: [],
    changes: [],
    stockChoice: null,
    ...partial,
  });

  const lastDialog = (): ConfirmDialogData =>
    dialogs.openConfirm.calls.mostRecent().args[0];

  function setup(products: TiendanubePublication[] = []): void {
    api.productsState.and.returnValue(of({ configured: true, products }));
    service.load();
  }

  beforeEach(() => {
    api = jasmine.createSpyObj<TiendanubeService>('TiendanubeService', [
      'productsState',
      'productPreview',
      'publishProduct',
      'unpublishProduct',
      'updateStoreProduct',
    ]);
    dialogs = jasmine.createSpyObj<FormDialogService>('FormDialogService', [
      'openConfirm',
    ]);
    dialogs.openConfirm.and.returnValue(of(true));
    TestBed.configureTestingModule({
      providers: [
        { provide: TiendanubeService, useValue: api },
        { provide: FormDialogService, useValue: dialogs },
      ],
    });
    service = TestBed.inject(TiendanubePublicationService);
  });

  it('ofrece las acciones según el estado y solo al admin', () => {
    const labels = () =>
      service.actionsFor('p1', true).map((item) => item.action);
    setup();
    expect(labels()).toEqual(['publish']);
    expect(service.actionsFor('p1', false)).toEqual([]);

    api.productsState.and.returnValue(
      of({ configured: true, products: [row(false)] }),
    );
    service.load(true);
    expect(labels()).toEqual(['publish', 'update']);

    api.productsState.and.returnValue(
      of({ configured: true, products: [row(true)] }),
    );
    service.load(true);
    expect(labels()).toEqual(['unpublish', 'update']);
  });

  it('sin configurar no muestra nada', () => {
    api.productsState.and.returnValue(
      of({ configured: false, products: [row(true)] }),
    );
    service.load();
    expect(service.publishedOf('p1')).toBeNull();
    expect(service.actionsFor('p1', true)).toEqual([]);
    expect(service.error()).toBeFalse();
  });

  it('si la consulta falla no hay etiquetas ni acciones y se puede reintentar', () => {
    api.productsState.and.returnValue(throwError(() => ({})));
    service.load();
    expect(service.error()).toBeTrue();
    expect(service.actionsFor('p1', true)).toEqual([]);

    setup([row(true)]);
    expect(service.error()).toBeFalse();
    expect(service.publishedOf('p1')).toBeTrue();
  });

  it('no repite la consulta sin force', () => {
    setup();
    service.load();
    expect(api.productsState).toHaveBeenCalledTimes(1);
  });

  it('publica uno nuevo tras consultar y confirmar, con los avisos', async () => {
    setup();
    api.productPreview.and.returnValue(of(preview({ warnings: ['Sin foto.'] })));
    api.publishProduct.and.returnValue(of(row(true)));

    const message = await service.run(product, 'publish');

    expect(lastDialog().message).toBe(
      'Se va a crear “Taza” en Tiendanube y va a quedar visible.',
    );
    expect(lastDialog().notes).toEqual(['Sin foto.']);
    expect(message).toBe('“Taza” se publicó en Tiendanube.');
    expect(service.publishedOf('p1')).toBeTrue();
    expect(service.busy()).toBeNull();
  });

  it('publica uno oculto sin pedir la vista previa', async () => {
    setup([row(false)]);
    api.publishProduct.and.returnValue(of(row(true)));
    await service.run(product, 'publish');
    expect(api.productPreview).not.toHaveBeenCalled();
    expect(lastDialog().message).toContain('con los datos que ya tiene la tienda');
  });

  it('cancelar no modifica la tienda', async () => {
    setup([row(true)]);
    dialogs.openConfirm.and.returnValue(of(false));
    expect(await service.run(product, 'unpublish')).toBeNull();
    expect(api.unpublishProduct).not.toHaveBeenCalled();
    expect(service.busy()).toBeNull();
  });

  it('bloqueado: avisa y no publica', async () => {
    setup();
    api.productPreview.and.returnValue(
      of(preview({ blockedReason: 'Falta el precio.' })),
    );
    await service.run(product, 'publish');
    expect(lastDialog().alertOnly).toBeTrue();
    expect(lastDialog().message).toBe('Falta el precio.');
    expect(api.publishProduct).not.toHaveBeenCalled();
  });

  it('si ya apareció en la tienda, refresca y no lo crea', async () => {
    setup();
    api.productPreview.and.returnValue(
      of(preview({ inStore: true, published: true })),
    );
    await service.run(product, 'publish');
    expect(api.productsState).toHaveBeenCalledTimes(2);
    expect(api.publishProduct).not.toHaveBeenCalled();
    expect(lastDialog().alertOnly).toBeTrue();
  });

  it('actualizar sin cambios solo avisa', async () => {
    setup([row(true)]);
    api.productPreview.and.returnValue(
      of(preview({ inStore: true, published: true })),
    );
    await service.run(product, 'update');
    expect(lastDialog().message).toBe('Ya está al día en Tiendanube.');
    expect(api.updateStoreProduct).not.toHaveBeenCalled();
  });

  it('actualizar lista los cambios antes de enviarlos', async () => {
    setup([row(true)]);
    api.productPreview.and.returnValue(
      of(
        preview({
          inStore: true,
          published: true,
          changes: [
            { field: 'price', label: 'Precio', from: '$9.000', to: '$10.500' },
          ],
        }),
      ),
    );
    api.updateStoreProduct.and.returnValue(of(row(true)));
    const message = await service.run(product, 'update');
    expect(lastDialog().lines).toEqual([
      { label: 'Precio', value: '$9.000 → $10.500' },
    ]);
    expect(lastDialog().confirmLabel).toBe('Actualizar');
    expect(message).toBe('“Taza” se actualizó en Tiendanube.');
  });

  it('con stock 0 pregunta y manda lo elegido', async () => {
    setup([row(true)]);
    api.updateStoreProduct.and.returnValue(of(row(true)));
    api.productPreview.and.returnValue(
      of(
        preview({
          inStore: true,
          published: true,
          stockChoice: { current: '4' },
        }),
      ),
    );
    dialogs.openConfirm.and.callFake((data) => {
      expect(data.choice?.selected).toBeNull();
      data.choice?.onSelect('unlimited');
      return of(true);
    });
    await service.run(product, 'update');
    expect(api.updateStoreProduct).toHaveBeenCalledOnceWith('p1', true);
  });

  it('nombra los talles con stock 0 si no son todos', async () => {
    setup([row(true)]);
    api.productPreview.and.returnValue(
      of(
        preview({
          inStore: true,
          published: true,
          stockChoice: { current: '4', options: ['M', 'XL'] },
        }),
      ),
    );
    dialogs.openConfirm.and.returnValue(of(false));
    await service.run(product, 'update');
    expect(lastDialog().choice?.label).toBe(
      'En Odell tienen stock 0: M, XL. ¿Qué stock va a Tiendanube? Hoy tiene: 4.',
    );
  });

  it('con stock 0 arranca en lo que ya tiene la tienda', async () => {
    setup([row(true)]);
    api.updateStoreProduct.and.returnValue(of(row(true)));
    api.productPreview.and.returnValue(
      of(
        preview({
          inStore: true,
          published: true,
          stockChoice: { current: '0' },
        }),
      ),
    );
    await service.run(product, 'update');
    expect(lastDialog().choice?.selected).toBe('zero');
    expect(api.updateStoreProduct).toHaveBeenCalledOnceWith('p1', false);
  });

  it('al crear con stock 0 también pregunta', async () => {
    setup();
    api.publishProduct.and.returnValue(of(row(true)));
    api.productPreview.and.returnValue(
      of(preview({ stockChoice: { current: null } })),
    );
    dialogs.openConfirm.and.callFake((data) => {
      data.choice?.onSelect('zero');
      return of(true);
    });
    await service.run(product, 'publish');
    expect(api.publishProduct).toHaveBeenCalledOnceWith('p1', false);
  });

  it('ante un error muestra el mensaje y vuelve a consultar el estado', async () => {
    setup([row(true)]);
    api.unpublishProduct.and.returnValue(
      throwError(() => ({ error: { message: 'La tienda no responde.' } })),
    );
    expect(await service.run(product, 'unpublish')).toBeNull();
    expect(lastDialog().message).toBe('La tienda no responde.');
    expect(lastDialog().alertOnly).toBeTrue();
    expect(api.productsState).toHaveBeenCalledTimes(2);
    expect(service.busy()).toBeNull();
  });

  it('no envía dos veces, ni con el diálogo abierto', async () => {
    setup([row(true)]);
    const answer = new Subject<boolean>();
    dialogs.openConfirm.and.returnValue(answer);
    api.unpublishProduct.and.returnValue(of(row(false)));

    const first = service.run(product, 'unpublish');
    const second = service.run(product, 'unpublish');
    expect(await second).toBeNull();
    answer.next(true);
    answer.complete();
    await first;

    expect(dialogs.openConfirm).toHaveBeenCalledTimes(1);
    expect(api.unpublishProduct).toHaveBeenCalledTimes(1);
    expect(service.publishedOf('p1')).toBeFalse();
  });
});
