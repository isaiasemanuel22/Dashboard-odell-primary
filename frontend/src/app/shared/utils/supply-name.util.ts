/**
 * Nombre para mostrar de un insumo: con sus características, para distinguir
 * los que se llaman igual («Remera lisa · M»). Solo texto: no usar para buscar
 * ni emparejar por nombre.
 */
export function supplyDisplayName(supply: {
  name: string;
  characteristicsLabel?: string;
}): string {
  const label = supply.characteristicsLabel?.trim();
  return label ? `${supply.name} · ${label}` : supply.name;
}
