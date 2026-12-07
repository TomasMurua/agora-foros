import { TiempoRelativoPipe } from './tiempo-relativo.pipe';

describe('TiempoRelativoPipe', () => {
  const pipe = new TiempoRelativoPipe();
  const AHORA = new Date('2026-12-07T15:00:00Z');

  /** Fecha ISO desplazada en segundos respecto de AHORA (negativo = pasado). */
  const desplazada = (segundos: number) => new Date(AHORA.getTime() + segundos * 1000).toISOString();

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(AHORA);
  });

  afterEach(() => jasmine.clock().uninstall());

  it('devuelve texto vacío si no hay fecha', () => {
    expect(pipe.transform(null)).toBe('');
    expect(pipe.transform(undefined)).toBe('');
    expect(pipe.transform('')).toBe('');
  });

  it('dice "hace un momento" para menos de un minuto', () => {
    expect(pipe.transform(desplazada(-30))).toBe('hace un momento');
    expect(pipe.transform(AHORA.toISOString())).toBe('hace un momento');
  });

  it('usa la unidad más grande que cabe', () => {
    expect(pipe.transform(desplazada(-5 * 60))).toBe('hace 5 minutos');
    expect(pipe.transform(desplazada(-2 * 3600))).toBe('hace 2 horas');
    expect(pipe.transform(desplazada(-3 * 86_400))).toBe('hace 3 días');
    expect(pipe.transform(desplazada(-14 * 86_400))).toBe('hace 2 semanas');
    expect(pipe.transform(desplazada(-60 * 86_400))).toBe('hace 2 meses');
    expect(pipe.transform(desplazada(-1100 * 86_400))).toBe('hace 3 años');
  });

  it('usa expresiones naturales para ayer y el año pasado', () => {
    expect(pipe.transform(desplazada(-86_400))).toBe('ayer');
    expect(pipe.transform(desplazada(-365 * 86_400))).toBe('el año pasado');
  });

  it('también entiende fechas futuras', () => {
    expect(pipe.transform(desplazada(86_400))).toBe('mañana');
    expect(pipe.transform(desplazada(10 * 60))).toBe('dentro de 10 minutos');
  });
});
