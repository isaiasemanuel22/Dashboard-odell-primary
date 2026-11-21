import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import {
  CreateProductPayload,
  FilamentType,
  Product,
  ProductType,
} from '../../../../core/models';
import { ProductsService } from '../../../../core/services/products.service';
import { createFdmFilamentLineId } from '../../../../shared/utils/fdm.helpers';
import { CatalogFacade } from '../../../../store/catalog/catalog.facade';
import { buildComboPresetFromPieces } from '../product-form-3mf-apply';
import {
  Plate3mfPieceInput,
  Product3mfPlatesService,
  plate3mfBaseName,
  plate3mfPieceName,
} from './product-3mf-plates.service';

function plate(n: number, grams: number): Plate3mfPieceInput {
  return {
    plate: n,
    filaments: [
      {
        id: createFdmFilamentLineId(),
        filamentType: FilamentType.PLA,
        grams,
        colorId: 'c1',
        source: '3mf',
      },
    ],
    printTimeHours: n,
    purgeGrams: 1.5,
    colorChanges: 2,
  };
}

describe('Product3mfPlatesService', () => {
  let created: CreateProductPayload[];
  let failPlate: number | null;
  let productCreated: jasmine.Spy;
  let service: Product3mfPlatesService;

  beforeEach(() => {
    created = [];
    failPlate = null;
    productCreated = jasmine.createSpy('productCreated');
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ProductsService,
          useValue: {
            createProduct: (payload: CreateProductPayload) => {
              if (
                failPlate != null &&
                payload.name.endsWith(`placa ${failPlate}`)
              ) {
                return throwError(
                  () =>
                    new HttpErrorResponse({
                      status: 400,
                      error: {
                        message: 'Ya existe un producto con ese nombre',
                      },
                    }),
                );
              }
              created.push(payload);
              return of({
                id: `prod-${created.length}`,
                name: payload.name,
              } as Product);
            },
          },
        },
        { provide: CatalogFacade, useValue: { productCreated } },
      ],
    });
    service = TestBed.inject(Product3mfPlatesService);
  });

  it('arma los nombres «<base> · placa N»', () => {
    expect(plate3mfPieceName(' Maceta ', 2)).toBe('Maceta · placa 2');
    expect(plate3mfBaseName('', 'Soporte.3MF')).toBe('Soporte');
    expect(plate3mfBaseName('Mi producto', 'x.3mf')).toBe('Mi producto');
  });

  it('crea un FDM sin publicar por placa con filamentos, horas y purga', async () => {
    const progress: Array<[number, number]> = [];
    const result = await service.generate(
      [plate(1, 10), plate(2, 20)],
      'Maceta',
      ['cat-1'],
      (done, total) => progress.push([done, total]),
    );

    expect(result.failed).toEqual([]);
    expect(result.created.map((c) => c.plate)).toEqual([1, 2]);
    expect(created.map((p) => p.name)).toEqual([
      'Maceta · placa 1',
      'Maceta · placa 2',
    ]);
    const second = created[1] as unknown as Record<string, unknown>;
    expect(second['type']).toBe(ProductType.FDM);
    expect(second['published']).toBe(false);
    expect(second['stock']).toBe(0);
    expect(second['grams']).toBe(20);
    expect(second['printTimeHours']).toBe(2);
    expect(second['purgeGrams']).toBe(1.5);
    expect(second['colorChanges']).toBe(2);
    expect(second['categoryIds']).toEqual(['cat-1']);
    expect(progress).toEqual([
      [0, 2],
      [1, 2],
      [2, 2],
    ]);
    expect(productCreated).toHaveBeenCalledTimes(1);
  });

  it('si una falla, sigue y reporta cuáles se crearon y cuáles no', async () => {
    failPlate = 2;
    const result = await service.generate(
      [plate(1, 10), plate(2, 20), plate(3, 5)],
      'Maceta',
      ['cat-1'],
    );
    expect(result.created.map((c) => c.plate)).toEqual([1, 3]);
    expect(result.failed.length).toBe(1);
    expect(result.failed[0].plate).toBe(2);
    expect(result.failed[0].name).toBe('Maceta · placa 2');
    expect(result.failed[0].message).toContain('nombre');
  });

  it('si todas fallan no recarga el catálogo', async () => {
    failPlate = 1;
    const result = await service.generate([plate(1, 10)], 'X', ['cat-1']);
    expect(result.created).toEqual([]);
    expect(productCreated).not.toHaveBeenCalled();
  });
});

describe('buildComboPresetFromPieces', () => {
  it('arma un combo con una unidad de cada pieza', () => {
    const preset = buildComboPresetFromPieces(
      [{ id: 'prod-1' } as Product, { id: 'prod-2' } as Product],
      'Maceta',
      ['cat-1'],
    );
    expect(preset.type).toBe(ProductType.COMBO);
    expect(preset.name).toBe('Maceta');
    expect(preset.categoryIds).toEqual(['cat-1']);
    expect(preset.components).toEqual([
      { productId: 'prod-1', quantity: 1 },
      { productId: 'prod-2', quantity: 1 },
    ]);
  });
});
