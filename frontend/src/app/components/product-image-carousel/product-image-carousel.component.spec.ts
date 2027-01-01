import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PhotoViewerService } from '../photo-viewer/photo-viewer.service';
import {
  ProductImageCarouselComponent,
  ProductImageCarouselVariant,
} from './product-image-carousel.component';

describe('Carrusel de producto: ver en grande', () => {
  const images = ['https://x/a.png', 'https://x/b.png'];
  let open: jasmine.Spy;

  function create(variant: ProductImageCarouselVariant, link?: string) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    open = spyOn(TestBed.inject(PhotoViewerService), 'open');
    const fixture = TestBed.createComponent(ProductImageCarouselComponent);
    fixture.componentRef.setInput('alt', 'Taza');
    fixture.componentRef.setInput('images', images);
    fixture.componentRef.setInput('variant', variant);
    fixture.componentRef.setInput('link', link);
    fixture.detectChanges();
    return { fixture, host: fixture.nativeElement as HTMLElement };
  }

  for (const variant of ['detail', 'mobile'] as const) {
    it(`${variant}: abre en la foto actual`, () => {
      const { fixture, host } = create(variant);
      host.querySelector<HTMLButtonElement>('.carousel-nav--next')!.click();
      fixture.detectChanges();
      const zoom = host.querySelector<HTMLButtonElement>('.carousel-zoom')!;
      expect(zoom.getAttribute('aria-label')).toBe('Ver la foto 2 en grande');

      zoom.click();

      expect(open).toHaveBeenCalledOnceWith(images, 1, 'Taza');
    });
  }

  it('la tarjeta con link sigue entrando al producto', () => {
    const { host } = create('card', '/productos/1');
    expect(host.querySelector('.carousel-zoom')).toBeNull();
    expect(host.querySelector('.carousel-slide-link')).not.toBeNull();
  });
});
