import { Injectable, signal } from '@angular/core';
import { SupplyFamilies } from '../../shared/utils/supply-choice.util';

/** Leyendas bajo los insumos de la receta; las provee el formulario de producto. */
@Injectable()
export class SupplyMatchNotes {
  readonly lines = signal<string[]>([]);
  /** Con esto el selector ofrece «todos los talles»; null si no corresponde. */
  readonly families = signal<SupplyFamilies | null>(null);
}
