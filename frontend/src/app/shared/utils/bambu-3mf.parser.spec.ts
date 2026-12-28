import { strToU8, zipSync } from 'fflate';
import {
  BAMBU_3MF_NOT_SLICED_WARNING,
  BAMBU_3MF_READ_ERROR,
  countToolChanges,
  mapUsedGrams,
  parseBambu3mfBytes,
  parseBambu3mfPlatesBytes,
  plateToParseResult,
  parsePurgeGramsFromGcode,
} from './bambu-3mf.parser';

function zipFrom(files: Record<string, string>): Uint8Array {
  const entries: Record<string, Uint8Array> = {};
  for (const [name, content] of Object.entries(files)) {
    entries[name] = strToU8(content);
  }
  return zipSync(entries);
}

const PROJECT_SETTINGS_2 = JSON.stringify({
  filament_type: ['PLA', 'PETG'],
  filament_colour: ['#111111', '#B91C1C'],
  filament_density: ['1.24', '1.27'],
  flush_volumes_matrix: [0, 800, 700, 0],
  flush_multiplier: [1],
});

const SLICE_INFO_2 = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <plate>
    <metadata key="index" value="1"/>
    <metadata key="prediction" value="15120"/>
    <metadata key="weight" value="55"/>
    <filament id="1" type="PLA" color="#111111" used_g="38" used_m="12"/>
    <filament id="2" type="PETG" color="#B91C1C" used_g="17" used_m="6"/>
  </plate>
</config>`;

const GCODE_WITH_CHANGES = `; HEADER
; total flush weight = 9.0 g
G28
M620 S0
T0
G1 X10
M620 S1
T1
G1 X20
M620 S0
T0
G1 X30
`;

describe('bambu-3mf.parser', () => {
  it('lee un Bambu sliceado con 2 colores y gcode', () => {
    const bytes = zipFrom({
      'Metadata/slice_info.config': SLICE_INFO_2,
      'Metadata/project_settings.config': PROJECT_SETTINGS_2,
      'Metadata/plate_1.json': '{"index":1}',
      'Metadata/plate_1.gcode': GCODE_WITH_CHANGES,
      // El modelo 3D no debe descomprimirse; lo incluimos solo para el zip.
      '3D/3dmodel.model': 'HUGE'.repeat(1000),
    });

    const result = parseBambu3mfBytes(bytes);
    expect(result.sliced).toBe(true);
    expect(result.slicer).toBe('bambu');
    expect(result.plate).toBe(1);
    expect(result.plateCount).toBe(1);
    expect(result.printHours).toBe(4.2);
    expect(result.totalGrams).toBe(55);
    expect(result.filaments.length).toBe(2);
    expect(result.filaments[0].grams).toBe(38);
    expect(result.filaments[1].grams).toBe(17);
    expect(result.colorChanges).toBe(2);
    expect(result.purgeGrams).toBe(9);
    expect(mapUsedGrams(38, 9)).toBe(38);
  });

  it('estima purga desde la matriz si no hay total en el gcode', () => {
    const gcode = `
G28
M620 S0
T0
M620 S1
T1
M620 S0
T0
`;
    const bytes = zipFrom({
      'Metadata/slice_info.config': SLICE_INFO_2,
      'Metadata/project_settings.config': PROJECT_SETTINGS_2,
      'Metadata/plate_1.gcode': gcode,
    });
    const result = parseBambu3mfBytes(bytes);
    // cambios 0→1 (800) + 1→0 (700) = 1500 mm³ × 1 × ~1.255 / 1000 ≈ 1.9
    expect(result.colorChanges).toBe(2);
    expect(result.purgeGrams).toBeGreaterThan(0);
    expect(result.purgeGrams).toBeLessThan(5);
  });

  it('sliceado sin gcode: colorChanges null y purga estimada si hay matriz', () => {
    const bytes = zipFrom({
      'Metadata/slice_info.config': SLICE_INFO_2,
      'Metadata/project_settings.config': PROJECT_SETTINGS_2,
    });
    const result = parseBambu3mfBytes(bytes);
    expect(result.sliced).toBe(true);
    expect(result.colorChanges).toBeNull();
    // Sin cambios conocidos → null (no inventa cambios)
    expect(result.purgeGrams).toBeNull();
  });

  it('sin slicear: warning y colores desde project_settings', () => {
    const bytes = zipFrom({
      'Metadata/project_settings.config': PROJECT_SETTINGS_2,
      'Metadata/model_settings.config': '<config/>',
    });
    const result = parseBambu3mfBytes(bytes);
    expect(result.sliced).toBe(false);
    expect(result.printHours).toBeNull();
    expect(result.totalGrams).toBeNull();
    expect(result.filaments.length).toBe(2);
    expect(result.filaments[0].type).toBe('PLA');
    expect(result.filaments[0].grams).toBeNull();
    expect(result.warnings).toContain(BAMBU_3MF_NOT_SLICED_WARNING);
  });

  describe('varias placas', () => {
    const MULTI = `<?xml version="1.0"?>
<config>
  <plate>
    <metadata key="index" value="1"/>
    <metadata key="prediction" value="3600"/>
    <metadata key="weight" value="10"/>
    <filament id="1" type="PLA" color="#000000" used_g="10" used_m="3"/>
  </plate>
  <plate>
    <metadata key="index" value="2"/>
    <metadata key="prediction" value="7200"/>
    <metadata key="weight" value="20"/>
    <filament id="1" type="PLA" color="#FFFFFF" used_g="12" used_m="4"/>
    <filament id="2" type="PETG" color="#B91C1C" used_g="8" used_m="2"/>
  </plate>
  <plate>
    <metadata key="index" value="3"/>
    <metadata key="prediction" value="1810"/>
    <metadata key="weight" value="5"/>
    <filament id="1" type="PLA" color="#00FF00" used_g="5" used_m="1"/>
  </plate>
</config>`;
    const MODEL_SETTINGS = `<?xml version="1.0"?>
<config>
  <plate>
    <metadata key="plater_id" value="1"/>
    <metadata key="plater_name" value=""/>
  </plate>
  <plate>
    <metadata key="plater_id" value="2"/>
    <metadata key="plater_name" value="Tapa"/>
  </plate>
</config>`;
    const GCODE_PLATE_2 = `; total flush weight = 4.2 g
M620 S0
M620 S1
M620 S0
`;
    function multiBytes(): Uint8Array {
      return zipFrom({
        'Metadata/slice_info.config': MULTI,
        'Metadata/project_settings.config': PROJECT_SETTINGS_2,
        'Metadata/model_settings.config': MODEL_SETTINGS,
        'Metadata/plate_1.gcode': 'G28\nT0\n',
        'Metadata/plate_2.gcode': GCODE_PLATE_2,
        'Metadata/plate_3.gcode': 'G28\nT0\n',
        'Metadata/plate_1.json': '{}',
        'Metadata/plate_2.json': '{}',
        'Metadata/plate_3.json': '{}',
      });
    }

    it('devuelve todas las placas con gramos, horas y purga de cada una', () => {
      const result = parseBambu3mfPlatesBytes(multiBytes());
      expect(result.plateCount).toBe(3);
      expect(result.plates.map((p) => p.plate)).toEqual([1, 2, 3]);
      expect(result.plates.map((p) => p.totalGrams)).toEqual([10, 20, 5]);
      expect(result.plates.map((p) => p.printHours)).toEqual([1, 2, 1810 / 3600]);
      const second = result.plates[1];
      expect(second.filaments.map((f) => f.grams)).toEqual([12, 8]);
      expect(second.purgeGrams).toBe(4.2);
      expect(second.colorChanges).toBe(2);
      expect(result.plates[0].purgeGrams).not.toBe(4.2);
      expect(result.warnings).toEqual([]);
    });

    it('lee el nombre de la placa si lo tiene', () => {
      const result = parseBambu3mfPlatesBytes(multiBytes());
      expect(result.plates.map((p) => p.name)).toEqual([null, 'Tapa', null]);
    });

    it('la API de una placa usa la 1 por defecto y ya no avisa', () => {
      const result = parseBambu3mfBytes(multiBytes());
      expect(result.plate).toBe(1);
      expect(result.plateCount).toBe(3);
      expect(result.totalGrams).toBe(10);
      expect(result.warnings).toEqual([]);
    });

    it('la API de una placa permite elegir otra', () => {
      const result = parseBambu3mfBytes(multiBytes(), 2);
      expect(result.plate).toBe(2);
      expect(result.totalGrams).toBe(20);
      expect(result.printHours).toBe(2);
      expect(result.purgeGrams).toBe(4.2);
      expect(result.colorChanges).toBe(2);
      expect(result.filaments.length).toBe(2);
    });

    it('plateToParseResult arma el resultado de una placa elegida', () => {
      const all = parseBambu3mfPlatesBytes(multiBytes());
      const result = plateToParseResult(all, all.plates[2]);
      expect(result.plate).toBe(3);
      expect(result.plateCount).toBe(3);
      expect(result.totalGrams).toBe(5);
    });
  });

  it('archivo inválido lanza el mensaje de lectura', () => {
    expect(() => parseBambu3mfBytes(new Uint8Array([1, 2, 3, 4]))).toThrowError(
      BAMBU_3MF_READ_ERROR,
    );
  });

  it('cuenta cambios de herramienta sin la carga inicial', () => {
    expect(countToolChanges('T0\nT1\nT0\n')).toBe(2);
    expect(countToolChanges('M620 S0\nM620 S1\nM620 S1\nM620 S2\n')).toBe(2);
  });

  it('ignora herramientas especiales (S255, T255, T1000)', () => {
    const oneColor =
      'M620 S0A\nT0\nG1 X1\nT1000\nG1 X2\nT1000\nM620 S255\nT255\n';
    expect(countToolChanges(oneColor)).toBe(0);
    expect(
      countToolChanges(
        'M620 S0A\nT0\nM620 S1A\nT1\nT1000\nM620 S0A\nT0\nM620 S255\nT255\n',
      ),
    ).toBe(2);
  });

  it('decodifica entidades XML en el nombre de la placa', () => {
    const modelSettings = `<config>
  <plate>
    <metadata key="plater_id" value="1"/>
    <metadata key="plater_name" value="Body &amp; Hat (Red) &lt;1&gt; &quot;a&quot; &apos;b&apos; &#65;&#x42;"/>
  </plate>
</config>`;
    const bytes = zipFrom({
      'Metadata/slice_info.config': `<config><plate><metadata key="index" value="1"/><metadata key="weight" value="5"/><filament id="1" type="PLA" color="#000000" used_g="5"/></plate></config>`,
      'Metadata/model_settings.config': modelSettings,
      'Metadata/plate_1.gcode': 'T0\n',
    });
    expect(parseBambu3mfPlatesBytes(bytes).plates[0].name).toBe(
      'Body & Hat (Red) <1> "a" \'b\' AB',
    );
  });

  it('lee purga en gramos desde comentarios del gcode', () => {
    expect(
      parsePurgeGramsFromGcode('; total flush weight = 12.5 g\nG28\n'),
    ).toBe(12.5);
  });
});
