import { Injectable, signal } from '@angular/core';

/** Leyendas bajo los insumos de la receta; las provee el formulario de producto. */
@Injectable()
export class SupplyMatchNotes {
  readonly lines = signal<string[]>([]);
}
