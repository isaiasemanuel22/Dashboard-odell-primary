import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { Subject } from 'rxjs';
import { Product, ProductAttachment } from '../../../core/models';
import { ProductsService } from '../../../core/services/products.service';
import { storeProviders } from '../../../store';
import { ProductDetailComponent } from './product-detail.component';

const att = (name: string): ProductAttachment => ({
  id: name,
  name,
  url: 'https://x/' + name,
  mimeType: 'a/b',
  size: 1,
});

describe('Ficha del producto: cambios de adjuntos seguidos', () => {
  it('el que llega mientras se guarda el anterior se guarda después', () => {
    TestBed.configureTestingModule({
      imports: [ProductDetailComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        ...storeProviders,
      ],
    });
    const responses: Subject<Product>[] = [];
    const update = spyOn(
      TestBed.inject(ProductsService),
      'updateProduct',
    ).and.callFake(() => {
      responses.push(new Subject<Product>());
      return responses[responses.length - 1];
    });
    const detail = TestBed.createComponent(ProductDetailComponent)
      .componentInstance;
    detail.product = { id: 'p1', attachments: [att('a')] } as Product;

    detail.onAttachmentsChange([]);
    detail.onAttachmentsChange([att('b')]);
    expect(update).toHaveBeenCalledTimes(1);
    responses[0].next({ id: 'p1', attachments: [] } as unknown as Product);

    expect(update.calls.mostRecent().args[1]).toEqual({
      attachments: [att('b')],
    });
    expect(detail.attachments).toEqual([att('b')]);
  });
});
