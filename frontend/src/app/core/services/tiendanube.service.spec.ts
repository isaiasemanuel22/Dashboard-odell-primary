import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { environment } from '../../../environments/environment';
import { TiendanubeService } from './tiendanube.service';

describe('TiendanubeService', () => {
  let service: TiendanubeService;
  let http: HttpTestingController;
  const base = `${environment.apiUrl}/tiendanube`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(TiendanubeService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('status hace GET del estado', () => {
    service.status().subscribe();
    const req = http.expectOne(`${base}/status`);
    expect(req.request.method).toBe('GET');
    req.flush({});
  });

  it('priceComparison hace GET de la comparación', () => {
    service.priceComparison().subscribe();
    const req = http.expectOne(`${base}/price-comparison`);
    expect(req.request.method).toBe('GET');
    req.flush({});
  });
});
