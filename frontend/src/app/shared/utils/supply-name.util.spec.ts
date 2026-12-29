import { supplyDisplayName } from './supply-name.util';

describe('supplyDisplayName', () => {
  it('suma las características al nombre', () => {
    expect(
      supplyDisplayName({
        name: 'Remera lisa',
        characteristicsLabel: 'M · Peinado 20.1',
      }),
    ).toBe('Remera lisa · M · Peinado 20.1');
  });

  it('sin características deja el nombre igual', () => {
    expect(supplyDisplayName({ name: 'Taza' })).toBe('Taza');
    expect(
      supplyDisplayName({ name: 'Taza', characteristicsLabel: '  ' }),
    ).toBe('Taza');
  });
});
