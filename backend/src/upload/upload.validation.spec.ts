import {
  GCODE_NOT_STORED_MESSAGE,
  detectImageMime,
  isAllowedAttachmentExtension,
  isAllowedImageExtension,
  isBlockedAttachmentExtension,
  resolveAttachmentFolder,
  validateUploadedAttachment,
} from './upload.validation';

describe('resolveAttachmentFolder', () => {
  it('usa products por defecto y acepta orders, quotes y chats', () => {
    expect(resolveAttachmentFolder()).toBe('products/attachments');
    expect(resolveAttachmentFolder('orders')).toBe('orders/attachments');
    expect(resolveAttachmentFolder(' Quotes ')).toBe('quotes/attachments');
    expect(resolveAttachmentFolder('chats')).toBe('chats/attachments');
  });

  it('rechaza carpetas fuera de la lista blanca', () => {
    expect(() => resolveAttachmentFolder('../etc')).toThrow();
    expect(() => resolveAttachmentFolder('users')).toThrow();
  });
});

describe('upload.validation', () => {
  it('acepta extensiones permitidas', () => {
    expect(isAllowedImageExtension('foto.jpg')).toBe(true);
    expect(isAllowedImageExtension('foto.exe')).toBe(false);
  });

  it('detecta PNG por magic bytes', () => {
    const buffer = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    expect(detectImageMime(buffer)).toBe('image/png');
  });

  it('rechaza contenido no imagen', () => {
    expect(detectImageMime(Buffer.from('not-an-image'))).toBeNull();
  });

  it('bloquea ejecutables como adjuntos', () => {
    expect(isBlockedAttachmentExtension('setup.exe')).toBe(true);
    expect(
      validateUploadedAttachment({
        originalname: 'setup.exe',
        mimetype: 'application/octet-stream',
      } as Express.Multer.File).ok,
    ).toBe(false);
  });

  it('acepta adjuntos genéricos', () => {
    const result = validateUploadedAttachment({
      originalname: 'modelo.stl',
      mimetype: 'model/stl',
      size: 1024,
    } as Express.Multer.File);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.mime).toBe('model/stl');
    }
  });

  it('normaliza .3mf a model/3mf aunque el mime sea octet-stream o vacío', () => {
    const octet = validateUploadedAttachment({
      originalname: 'pieza.3mf',
      mimetype: 'application/octet-stream',
      size: 2048,
    } as Express.Multer.File);
    expect(octet.ok).toBe(true);
    if (octet.ok) expect(octet.mime).toBe('model/3mf');

    const empty = validateUploadedAttachment({
      originalname: 'pieza.3mf',
      mimetype: '',
      size: 2048,
    } as Express.Multer.File);
    expect(empty.ok).toBe(true);
    if (empty.ok) expect(empty.mime).toBe('model/3mf');
  });

  it('lista blanca de adjuntos: bloquea html y svg, acepta pdf y modelos', () => {
    expect(isAllowedAttachmentExtension('x.html')).toBe(false);
    expect(isAllowedAttachmentExtension('x.SVG')).toBe(false);
    expect(isAllowedAttachmentExtension('x.pdf')).toBe(true);
    expect(isAllowedAttachmentExtension('x.3mf')).toBe(true);
    expect(
      validateUploadedAttachment({
        originalname: 'pagina.html',
        mimetype: 'text/html',
      } as Express.Multer.File).ok,
    ).toBe(false);
  });

  it('webp exige WEBP en los bytes 8-11', () => {
    const riff = Buffer.from('RIFF\x00\x00\x00\x00WAVEfmt ', 'binary');
    expect(detectImageMime(riff)).toBeNull();
    const webp = Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 ', 'binary');
    expect(detectImageMime(webp)).toBe('image/webp');
  });
});

describe('G-code y tipos de diseño o resina', () => {
  const file = (originalname: string, mimetype = 'application/octet-stream') =>
    ({ originalname, mimetype }) as Express.Multer.File;

  it('no guarda .gcode ni .gcode.3mf en productos, pedidos y presupuestos', () => {
    for (const folder of ['products', 'orders', 'quotes']) {
      for (const name of ['a.gcode', 'A.GCODE.3MF']) {
        expect(
          validateUploadedAttachment(
            file(name),
            resolveAttachmentFolder(folder),
          ),
        ).toEqual({ ok: false, reason: GCODE_NOT_STORED_MESSAGE });
      }
    }
  });

  it('en chats queda como estaba', () => {
    const chats = resolveAttachmentFolder('chats');
    expect(validateUploadedAttachment(file('a.gcode.3mf'), chats).ok).toBe(
      true,
    );
    expect(validateUploadedAttachment(file('a.gcode'), chats).ok).toBe(false);
  });

  it('acepta Corel, diseño y resina, siempre como descarga', () => {
    const extensions =
      'cdr ai eps psd ctb cbddlp lys lyt chitubox photon pwmx pwmo goo';
    for (const extension of extensions.split(' ')) {
      expect(
        validateUploadedAttachment(file(`a.${extension}`, 'text/html')),
      ).toEqual({ ok: true, mime: 'application/octet-stream' });
    }
  });

  it('el .3mf y el .stl siguen entrando', () => {
    expect(validateUploadedAttachment(file('a.3mf')).ok).toBe(true);
    expect(validateUploadedAttachment(file('a.stl')).ok).toBe(true);
  });
});
