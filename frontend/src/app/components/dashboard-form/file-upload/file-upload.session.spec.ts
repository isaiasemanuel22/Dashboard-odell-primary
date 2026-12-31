import { FileUploadSession } from './file-upload.session';

describe('Mensaje de una subida que falla', () => {
  it('muestra el del servidor, que llega en una lista', () => {
    const error = { error: { message: ['Tipo de archivo no permitido'] } };
    expect(FileUploadSession.uploadError(error)).toBe('Tipo de archivo no permitido');
  });

  it('también si llega como texto, y si no hay usa uno general', () => {
    expect(FileUploadSession.uploadError({ error: { message: 'No entra' } })).toBe('No entra');
    expect(FileUploadSession.uploadError({ error: { message: [] } })).toBe('Error al subir el archivo');
  });
});
