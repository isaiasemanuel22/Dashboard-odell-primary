/** Opción de `db-cascade-select`; hasta dos niveles. */
export interface DbCascadeOption {
  value: string;
  label: string;
  /** Dato corto a la derecha, en gris (por ejemplo, el stock). */
  detail?: string;
  /** Cómo se lee en el campo una vez elegida; sin esto, `label`. */
  selectedLabel?: string;
  /** Con hijas: no se elige, solo abre el submenú. */
  disabled?: boolean;
  children?: DbCascadeOption[];
}
