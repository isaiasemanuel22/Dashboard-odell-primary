import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { GCODE_NOT_STORED_MESSAGE } from '../../../shared/utils/gcode-file.util';
import { DbAttachmentUploadComponent } from './db-attachment-upload.component';

@Component({
  standalone: true,
  imports: [DbAttachmentUploadComponent],
  template: `<db-attachment-upload [uploadFn]="upload" [previewBeforeUpload]="false" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class OnPushHostComponent {
  readonly upload = async (file: File) => ({
    url: 'https://x/' + file.name,
    name: file.name,
    mimeType: 'model/3mf',
    size: file.size,
  });
}

describe('Adjuntos dentro de una pantalla OnPush', () => {
  it('al terminar de subir muestra el nombre sin que nadie marque nada más', async () => {
    const fixture = TestBed.createComponent(OnPushHostComponent);
    fixture.detectChanges();
    const input: HTMLInputElement = fixture.nativeElement.querySelector('input[type=file]');
    const files = new DataTransfer();
    files.items.add(new File(['b'], 'pieza.3mf'));
    input.files = files.files;

    input.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('pieza.3mf');
  });
});

describe('Adjuntos: el .gcode no se sube', () => {
  it('lo descarta, avisa y sube el resto de la tanda', async () => {
    const fixture = TestBed.createComponent(DbAttachmentUploadComponent);
    const upload = jasmine
      .createSpy('uploadFn')
      .and.callFake(async (file: File) => ({
        url: 'https://x/' + file.name,
        name: file.name,
        mimeType: 'model/3mf',
        size: file.size,
      }));
    fixture.componentRef.setInput('uploadFn', upload);
    fixture.componentRef.setInput('previewBeforeUpload', false);
    const component = fixture.componentInstance;

    component.addFiles([new File(['a'], 'a.gcode.3mf'), new File(['b'], 'b.3mf')]);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(upload.calls.allArgs().map(([file]) => file.name)).toEqual(['b.3mf']);
    expect(component.attachments.map((item) => item.name)).toEqual(['b.3mf']);
    expect(fixture.nativeElement.textContent).toContain(GCODE_NOT_STORED_MESSAGE);
  });

  it('un .gcode ya guardado se sigue mostrando', () => {
    const fixture = TestBed.createComponent(DbAttachmentUploadComponent);
    fixture.componentInstance.writeValue([
      { id: '1', name: 'viejo.gcode.3mf', url: 'u', mimeType: 'model/3mf', size: 1 },
    ]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('viejo.gcode.3mf');
  });
});
