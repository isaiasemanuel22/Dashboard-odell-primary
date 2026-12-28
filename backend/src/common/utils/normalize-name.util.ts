/** Sin tildes, mayúsculas ni espacios repetidos. La ñ se conserva. */
export function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/(?!(?<=n)\u0303)\p{Diacritic}/giu, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}
