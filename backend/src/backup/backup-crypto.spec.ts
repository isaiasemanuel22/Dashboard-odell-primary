import { randomBytes } from 'crypto';
import { decryptBackup, encryptBackup, parseBackupKey } from './backup-crypto';

describe('cifrado del respaldo', () => {
  const key = randomBytes(32);
  const text = JSON.stringify({ hola: 'ñandú', n: 0.1 + 0.2 });

  it('va y vuelve, con IV distinto cada vez', () => {
    const first = encryptBackup(text, key);
    const second = encryptBackup(text, key);
    expect(decryptBackup(first, key)).toBe(text);
    expect(first.equals(second)).toBe(false);
  });

  it('falla con otra clave', () => {
    expect(() =>
      decryptBackup(encryptBackup(text, key), randomBytes(32)),
    ).toThrow('clave equivocada');
  });

  it('falla si se altera cualquier parte del archivo', () => {
    const file = encryptBackup(text, key);
    // marca, versión, IV, tag y datos
    for (const position of [0, 7, 8, 20, file.length - 1]) {
      const altered = Buffer.from(file);
      altered[position] ^= 0xff;
      expect(() => decryptBackup(altered, key)).toThrow();
    }
    expect(() => decryptBackup(file.subarray(0, 30), key)).toThrow();
  });

  it('valida la clave sin mostrarla', () => {
    expect(parseBackupKey(key.toString('base64')).equals(key)).toBe(true);
    for (const bad of [undefined, '', 'corta', key.toString('hex')]) {
      expect(() => parseBackupKey(bad)).toThrow('32 bytes en base64');
    }
    const short = randomBytes(16).toString('base64');
    expect(() => parseBackupKey(short)).toThrow('32 bytes en base64');
    expect(() => parseBackupKey(short)).not.toThrow(short);
  });
});
