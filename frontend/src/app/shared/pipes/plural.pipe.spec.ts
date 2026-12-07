import { PluralPipe } from './plural.pipe';

describe('PluralPipe', () => {
  const pipe = new PluralPipe();

  it('elige singular o plural según la cantidad', () => {
    expect(pipe.transform(1, 'tema', 'temas')).toBe('1 tema');
    expect(pipe.transform(2, 'tema', 'temas')).toBe('2 temas');
  });

  it('trata null y undefined como cero', () => {
    expect(pipe.transform(null, 'comentario', 'comentarios')).toBe('0 comentarios');
    expect(pipe.transform(undefined, 'vista', 'vistas')).toBe('0 vistas');
  });

  it('separa los miles como en Chile', () => {
    expect(pipe.transform(12000, 'vista', 'vistas')).toBe('12.000 vistas');
  });
});
