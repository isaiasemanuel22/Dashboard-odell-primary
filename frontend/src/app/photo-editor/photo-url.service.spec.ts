import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../environments/environment';
import { URL_ERROR, createCanvas } from './photo-files.util';
import { PhotoUrlService } from './photo-url.service';

const STORED =
  'https://firebasestorage.googleapis.com/v0/b/x/o/products%2Fa.png?alt=media&token=1';

const png = () =>
  new Promise<Blob>((resolve) =>
    createCanvas({ width: 4, height: 3 }).toBlob((blob) => resolve(blob!)),
  );

describe('PhotoUrlService', () => {
  let service: PhotoUrlService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(PhotoUrlService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const request = () =>
    http.expectOne((r) => r.url === `${environment.apiUrl}/upload/image`);

  it('una foto guardada se pide por la API', async () => {
    const blob = await png();
    const opened = service.open(STORED);
    const sent = request();
    expect(sent.request.params.get('url')).toBe(STORED);
    expect(sent.request.responseType).toBe('blob');
    sent.flush(blob);

    const bitmap = await opened;
    expect([bitmap.width, bitmap.height]).toEqual([4, 3]);
    bitmap.close();
  });

  it('lo local se lee directo, sin la API', async () => {
    const realFetch = window.fetch.bind(window);
    const data = createCanvas({ width: 2, height: 2 }).toDataURL();
    const spy = spyOn(window, 'fetch').and.callFake((_url, init) => realFetch(data, init));

    (await service.open('/logo.png')).close();

    expect(spy).toHaveBeenCalledWith('/logo.png', jasmine.anything());
    http.expectNone(() => true);
  });

  it('si falla, avisa con el mensaje de siempre', async () => {
    const opened = service.open(STORED);
    request().flush(new Blob(), { status: 404, statusText: 'Not Found' });

    await expectAsync(opened).toBeRejectedWithError(URL_ERROR);
  });
});
