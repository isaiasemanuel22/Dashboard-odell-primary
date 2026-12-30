/** El G-code se lee para completar datos y se descarta: nunca se guarda (§30.2). */
export function isGcodeFileName(name: string): boolean {
  return /\.gcode(\.3mf)?$/i.test(name.trim());
}

export const GCODE_NOT_STORED_MESSAGE =
  'El .gcode no se guarda: solo se lee para completar los datos. Guardá el .3mf o el .stl.';

export const GCODE_READ_ONLY_HINT =
  'Solo se lee para completar los datos, no se guarda';
