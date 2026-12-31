import {
  BAMBU_3MF_READ_ERROR,
  Bambu3mfPlatesResult,
  parseBambu3mfPlatesFile,
} from './bambu-3mf.parser';
import { parseGcodeFile } from './gcode.parser';

/** Lee un archivo laminado: .3mf (Bambu Studio y Orca) o .gcode de cualquier marca. */
export async function parsePrintFile(file: File): Promise<Bambu3mfPlatesResult> {
  const name = file.name.trim();
  if (/\.gcode$/i.test(name)) return parseGcodeFile(file);
  if (/\.3mf$/i.test(name)) return parseBambu3mfPlatesFile(file);
  throw new Error(BAMBU_3MF_READ_ERROR);
}
