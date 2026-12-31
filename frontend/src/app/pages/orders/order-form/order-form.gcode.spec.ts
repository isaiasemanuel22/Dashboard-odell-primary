import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { MediaUploadService } from '../../../core/services/media-upload.service';
import { storeProviders } from '../../../store';
import { OrderFormComponent } from './order-form.component';

describe('Pedido o presupuesto: el .gcode no va a Adjuntos (§30.1)', () => {
  let upload: jasmine.Spy;
  let form: OrderFormComponent;

  beforeEach(() => {
    upload = jasmine
      .createSpy('uploadDocumentAttachment')
      .and.returnValue(of({ url: 'u', name: 'm.3mf', mimeType: 'model/3mf', size: 1 }));
    TestBed.configureTestingModule({
      imports: [OrderFormComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        ...storeProviders,
        { provide: MediaUploadService, useValue: { uploadDocumentAttachment: upload } },
      ],
    });
    form = TestBed.createComponent(OrderFormComponent).componentInstance;
  });

  it('no sube ni deja el guardado esperando', async () => {
    const warning = await form.attach3mf(new File(['x'], 'p.gcode.3mf'));
    expect(warning).toBeNull();
    expect(upload).not.toHaveBeenCalled();
    expect(form.attachments).toEqual([]);
    expect((form as unknown as { pending3mfUploads: number }).pending3mfUploads).toBe(0);
  });

  it('un .3mf común se adjunta como antes', async () => {
    await form.attach3mf(new File(['x'], 'm.3mf'));
    expect(upload).toHaveBeenCalledTimes(1);
    expect(form.attachments.map((item) => item.name)).toEqual(['m.3mf']);
  });
});
