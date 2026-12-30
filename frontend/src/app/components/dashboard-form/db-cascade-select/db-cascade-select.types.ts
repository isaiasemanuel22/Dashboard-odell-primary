/** Opción de `db-cascade-select`; hasta dos niveles. */
export interface DbCascadeOption {
  value: string;
  label: string;
  /** Con hijas: no se elige, solo abre el submenú. */
  disabled?: boolean;
  children?: DbCascadeOption[];
}
