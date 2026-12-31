import { isGcodeFileName } from './gcode-file.util';

describe('isGcodeFileName', () => {
  it('reconoce .gcode.3mf y .gcode sin mirar mayúsculas', () => {
    for (const name of ['a.gcode.3mf', 'A.GCODE.3MF', 'a.gcode', 'pieza.GCode ']) {
      expect(isGcodeFileName(name)).withContext(name).toBeTrue();
    }
  });

  it('deja pasar el .3mf, el .stl y nombres parecidos', () => {
    for (const name of ['a.3mf', 'a.stl', 'gcode.3mf', 'a.gcode.zip', 'a.gcode.3mf.stl']) {
      expect(isGcodeFileName(name)).withContext(name).toBeFalse();
    }
  });
});
