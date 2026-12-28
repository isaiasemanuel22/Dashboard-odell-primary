import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { environment } from '../../../environments/environment';
import { SaveStatusService } from './save-status.service';

const healthUrl = `${environment.apiUrl}/health`;

describe('SaveStatusService', () => {
  let service: SaveStatusService;
  let http: HttpTestingController;
  let visibility: DocumentVisibilityState;

  /** Deja terminar la promesa de la consulta. */
  const settle = async () => {
    for (let i = 0; i < 3; i++) await Promise.resolve();
  };

  async function answer(status: 'ok' | 'degraded'): Promise<void> {
    http.expectOne(healthUrl).flush({ status, uptime: 1 });
    await settle();
  }

  function changeVisibility(state: DocumentVisibilityState): void {
    visibility = state;
    document.dispatchEvent(new Event('visibilitychange'));
  }

  beforeEach(() => {
    visibility = 'visible';
    spyOnProperty(document, 'visibilityState').and.callFake(() => visibility);
    jasmine.clock().install();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(SaveStatusService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    service.stop();
    jasmine.clock().uninstall();
    http.verify();
  });

  it('consulta al arrancar y refleja el estado del guardado', async () => {
    service.start();
    await answer('degraded');
    expect(service.failing()).toBeTrue();

    jasmine.clock().tick(30_000);
    await answer('ok');
    expect(service.failing()).toBeFalse();
  });

  it('si falla la consulta conserva el último valor', async () => {
    service.start();
    await answer('degraded');

    jasmine.clock().tick(30_000);
    http.expectOne(healthUrl).error(new ProgressEvent('error'));
    await settle();

    expect(service.failing()).toBeTrue();
  });

  it('no consulta con la pestaña oculta y consulta al volver', async () => {
    service.start();
    await answer('ok');

    changeVisibility('hidden');
    jasmine.clock().tick(90_000);
    http.expectNone(healthUrl);

    changeVisibility('visible');
    await answer('degraded');
    expect(service.failing()).toBeTrue();
  });

  it('no duplica el arranque ni superpone consultas', async () => {
    service.start();
    service.start();
    changeVisibility('visible');
    await answer('ok');

    jasmine.clock().tick(30_000);
    await answer('ok');
  });

  it('al detenerse deja de consultar', async () => {
    service.start();
    await answer('ok');

    service.stop();
    jasmine.clock().tick(60_000);
    changeVisibility('visible');

    http.expectNone(healthUrl);
  });
});
