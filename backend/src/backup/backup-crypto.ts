import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';
import { gunzipSync, gzipSync } from 'zlib';

const MAGIC = Buffer.from('ODELLBK', 'ascii');
const FILE_VERSION = 1;
const HEADER_LENGTH = MAGIC.length + 1;
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const KEY_LENGTH = 32;

/** Lee la clave en base64. El error nunca incluye su contenido. */
export function parseBackupKey(value: string | undefined): Buffer {
  const text = value?.trim() ?? '';
  const key = Buffer.from(text, 'base64');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(text) || key.length !== KEY_LENGTH) {
    throw new Error('BACKUP_ENCRYPTION_KEY debe ser de 32 bytes en base64');
  }
  return key;
}

/** Archivo: marca + versión + IV + tag + gzip cifrado con AES-256-GCM. */
export function encryptBackup(plain: string, key: Buffer): Buffer {
  const header = Buffer.concat([MAGIC, Buffer.from([FILE_VERSION])]);
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(header);
  const data = Buffer.concat([
    cipher.update(gzipSync(Buffer.from(plain, 'utf8'))),
    cipher.final(),
  ]);
  return Buffer.concat([header, iv, cipher.getAuthTag(), data]);
}

export function decryptBackup(file: Buffer, key: Buffer): string {
  const dataStart = HEADER_LENGTH + IV_LENGTH + TAG_LENGTH;
  if (
    file.length <= dataStart ||
    !file.subarray(0, MAGIC.length).equals(MAGIC)
  ) {
    throw new Error('El archivo no es una copia de Odell');
  }
  if (file[MAGIC.length] !== FILE_VERSION) {
    throw new Error('Versión de archivo de copia no soportada');
  }
  const iv = file.subarray(HEADER_LENGTH, HEADER_LENGTH + IV_LENGTH);
  const tag = file.subarray(HEADER_LENGTH + IV_LENGTH, dataStart);
  const decipher = createDecipheriv('aes-256-gcm', key, iv, {
    authTagLength: TAG_LENGTH,
  });
  decipher.setAAD(file.subarray(0, HEADER_LENGTH));
  decipher.setAuthTag(tag);
  let compressed: Buffer;
  try {
    compressed = Buffer.concat([
      decipher.update(file.subarray(dataStart)),
      decipher.final(),
    ]);
  } catch {
    throw new Error(
      'No se pudo descifrar: clave equivocada o archivo alterado',
    );
  }
  return gunzipSync(compressed).toString('utf8');
}
