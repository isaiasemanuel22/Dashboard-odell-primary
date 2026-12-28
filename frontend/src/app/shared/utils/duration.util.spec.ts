import { formatDuration, hoursToParts, partsToHours } from './duration.util';

describe('duration.util', () => {
  it('pasa horas decimales a h, min y s', () => {
    expect(hoursToParts(0.45)).toEqual({ hours: 0, minutes: 27, seconds: 0 });
    expect(hoursToParts(1.9999999)).toEqual({ hours: 2, minutes: 0, seconds: 0 });
    expect(hoursToParts(-1)).toEqual({ hours: 0, minutes: 0, seconds: 0 });
  });

  it('ida y vuelta: ningún segundo se pierde', () => {
    for (let s = 0; s <= 3 * 3600; s++) {
      if (partsToHours(hoursToParts(s / 3600)) !== s / 3600) {
        fail(`se perdió el segundo ${s}`);
        return;
      }
    }
    expect(true).toBeTrue();
  });

  it('muestra solo las partes que hacen falta', () => {
    expect(formatDuration(4.2)).toBe('4 h 12 min');
    expect(formatDuration(0.45)).toBe('27 min');
    expect(formatDuration(3605 / 3600)).toBe('1 h 5 s');
    expect(formatDuration(2)).toBe('2 h');
    expect(formatDuration(null)).toBe('0 min');
  });
});
