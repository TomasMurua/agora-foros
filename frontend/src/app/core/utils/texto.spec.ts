import { normalizar } from './texto';

describe('normalizar', () => {
  it('quita tildes, diéresis y la tilde de la ñ', () => {
    expect(normalizar('Programación')).toBe('programacion');
    expect(normalizar('Pingüino')).toBe('pinguino');
    expect(normalizar('Ñuñoa')).toBe('nunoa');
  });

  it('pasa a minúsculas y quita espacios en los extremos', () => {
    expect(normalizar('  MÚSICA Y Cine  ')).toBe('musica y cine');
  });

  it('deja igual un texto que ya está normalizado', () => {
    expect(normalizar('videojuegos')).toBe('videojuegos');
    expect(normalizar('')).toBe('');
  });
});
