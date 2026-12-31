import { BadRequestException } from '@nestjs/common';
import { readFileSync } from 'fs';
import { extname } from 'path';

const IMAGE_SIGNATURES: Array<{
  mime: string;
  bytes: number[];
  offset?: number;
}> = [
  { mime: 'image/jpeg', bytes: [0xff, 0xd8, 0xff] },
  { mime: 'image/png', bytes: [0x89, 0x50, 0x4e, 0x47] },
  { mime: 'image/gif', bytes: [0x47, 0x49, 0x46] },
];

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp']);

export function isAllowedImageExtension(filename: string): boolean {
  const extension = extname(filename).toLowerCase();
  return ALLOWED_EXTENSIONS.has(extension);
}

export function detectImageMime(buffer: Buffer): string | null {
  for (const signature of IMAGE_SIGNATURES) {
    const offset = signature.offset ?? 0;
    if (buffer.length < offset + signature.bytes.length) continue;

    const matches = signature.bytes.every(
      (byte, index) => buffer[offset + index] === byte,
    );
    if (matches) return signature.mime;
  }

  if (buffer.length >= 12 && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return 'image/webp';
  }

  return null;
}

export function validateUploadedImage(
  file: Express.Multer.File,
): { ok: true; mime: string } | { ok: false; reason: string } {
  if (!isAllowedImageExtension(file.originalname)) {
    return { ok: false, reason: 'Extensión de archivo no permitida' };
  }

  const detectedMime = detectImageMime(file.buffer ?? readFileSync(file.path));
  if (!detectedMime) {
    return { ok: false, reason: 'El archivo no es una imagen válida' };
  }

  if (!file.mimetype.startsWith('image/')) {
    return { ok: false, reason: 'Tipo MIME inválido' };
  }

  return { ok: true, mime: detectedMime };
}

const BLOCKED_ATTACHMENT_EXTENSIONS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.com',
  '.msi',
  '.scr',
  '.ps1',
  '.sh',
  '.bash',
  '.dll',
  '.so',
  '.dylib',
  '.jar',
  '.app',
  '.deb',
  '.rpm',
  '.apk',
]);

export function isBlockedAttachmentExtension(filename: string): boolean {
  const extension = extname(filename).toLowerCase();
  return BLOCKED_ATTACHMENT_EXTENSIONS.has(extension);
}

/** Lista blanca de adjuntos: imágenes, PDF, modelos 3D y documentos comunes. */
const ALLOWED_ATTACHMENT_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.pdf',
  '.3mf',
  '.stl',
  '.obj',
  '.step',
  '.stp',
  '.txt',
  '.csv',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
]);

/** Diseño y laminado de resina: siempre se guardan para descargar. */
const DOWNLOAD_ONLY_EXTENSIONS = new Set([
  // Corel y diseño (estampado)
  '.cdr',
  '.ai',
  '.eps',
  '.psd',
  // Resina
  '.ctb',
  '.cbddlp',
  '.lys',
  '.lyt',
  '.chitubox',
  '.photon',
  '.pwmx',
  '.pwmo',
  '.goo',
]);

/** El G-code solo se lee para completar datos; fuera de Chats no se guarda. */
export const GCODE_NOT_STORED_MESSAGE =
  'El .gcode no se guarda: solo se lee para completar los datos. Guardá el .3mf o el .stl.';

export function isGcodeFileName(filename: string): boolean {
  return /\.gcode(\.3mf)?$/i.test(filename.trim());
}

/** Nunca se aceptan, aunque alguien los agregue a la lista blanca por error. */
const SCRIPTABLE_EXTENSIONS = new Set(['.html', '.htm', '.svg', '.xml', '.js']);

export function isAllowedAttachmentExtension(filename: string): boolean {
  const extension = extname(filename).toLowerCase();
  return (
    !SCRIPTABLE_EXTENSIONS.has(extension) &&
    (ALLOWED_ATTACHMENT_EXTENSIONS.has(extension) ||
      DOWNLOAD_ONLY_EXTENSIONS.has(extension))
  );
}

/** Normaliza MIME de adjuntos; .3mf → model/3mf aunque venga octet-stream o vacío. */
export function normalizeAttachmentMime(
  filename: string,
  mimeType: string | null | undefined,
): string {
  const extension = extname(filename).toLowerCase();
  if (extension === '.3mf') {
    return 'model/3mf';
  }
  // El MIME que manda el navegador no decide: así nunca se abre en la pestaña.
  if (DOWNLOAD_ONLY_EXTENSIONS.has(extension)) {
    return 'application/octet-stream';
  }
  const mime = mimeType?.trim();
  return mime || 'application/octet-stream';
}

export function validateUploadedAttachment(
  file: Express.Multer.File,
  folder = 'products/attachments',
): { ok: true; mime: string } | { ok: false; reason: string } {
  const name = file.originalname?.trim() ?? '';
  if (!name) {
    return { ok: false, reason: 'El archivo debe tener un nombre' };
  }

  if (!folder.startsWith('chats') && isGcodeFileName(name)) {
    return { ok: false, reason: GCODE_NOT_STORED_MESSAGE };
  }

  if (isBlockedAttachmentExtension(name)) {
    return { ok: false, reason: 'Tipo de archivo no permitido' };
  }

  if (!isAllowedAttachmentExtension(name)) {
    return {
      ok: false,
      reason:
        'Tipo de archivo no permitido (imágenes, PDF, modelos 3D y documentos)',
    };
  }

  const mime = normalizeAttachmentMime(name, file.mimetype);
  return { ok: true, mime };
}

/** Carpetas permitidas para `POST /upload/attachment`. */
export const ATTACHMENT_UPLOAD_FOLDERS = [
  'products',
  'orders',
  'quotes',
  'chats',
] as const;

/** Lista blanca de carpeta; `products` por defecto. Lanza si no está permitida. */
export function resolveAttachmentFolder(folder?: string): string {
  const key = (folder ?? '').trim().toLowerCase() || 'products';
  if (!(ATTACHMENT_UPLOAD_FOLDERS as readonly string[]).includes(key)) {
    throw new BadRequestException('Carpeta de adjuntos no permitida');
  }
  return `${key}/attachments`;
}
