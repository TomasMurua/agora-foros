import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { API_URL, SIN_CONEXION, conPunto, listaHal, mensajeDeError } from './api';

describe('api', () => {
  describe('listaHal', () => {
    it('saca la lista de _embedded', () => {
      expect(listaHal({ _embedded: { temas: [1, 2] } }, 'temas')).toEqual([1, 2]);
    });

    it('devuelve una lista vacía si la colección viene sin _embedded o es null', () => {
      expect(listaHal({}, 'temas')).toEqual([]);
      expect(listaHal(null, 'temas')).toEqual([]);
      expect(listaHal({ _embedded: { otros: [1] } }, 'temas')).toEqual([]);
    });
  });

  describe('mensajeDeError', () => {
    const error = (status: number, cuerpo: unknown) => new HttpErrorResponse({ status, error: cuerpo });

    it('avisa cuando no hay conexión con el servidor', () => {
      expect(mensajeDeError(error(0, null))).toBe(SIN_CONEXION);
    });

    it('usa el mensaje del backend y le agrega el punto final', () => {
      expect(mensajeDeError(error(409, { mensaje: 'El correo ya está registrado' }))).toBe(
        'El correo ya está registrado.',
      );
      expect(mensajeDeError(error(409, { mensaje: '¿Seguro?' }))).toBe('¿Seguro?');
    });

    it('prefiere el primer detalle de validación', () => {
      const cuerpo = { mensaje: 'Datos inválidos', detalles: { titulo: 'El título es obligatorio' } };
      expect(mensajeDeError(error(400, cuerpo))).toBe('El título es obligatorio.');
    });

    it('tiene un texto por defecto según el código HTTP', () => {
      expect(mensajeDeError(error(401, null))).toContain('sesión venció');
      expect(mensajeDeError(error(403, 'texto'))).toContain('No tienes permiso');
      expect(mensajeDeError(error(404, {}))).toContain('No encontramos');
      expect(mensajeDeError(error(500, {}))).toContain('no pudo completar');
    });

    it('cubre errores que no son HTTP', () => {
      expect(mensajeDeError(new Error('x'))).toContain('inesperado');
    });

    it('usa el mensaje general si los detalles vienen vacíos', () => {
      const cuerpo = { mensaje: 'Datos inválidos', detalles: {} };
      expect(mensajeDeError(error(400, cuerpo))).toBe('Datos inválidos.');
    });

    it('usa el texto por defecto si el cuerpo no trae mensaje ni detalles', () => {
      expect(mensajeDeError(error(400, { status: 400, error: 'Bad Request' }))).toContain('no pudo completar');
    });
  });

  describe('conPunto', () => {
    it('quita los espacios de los extremos y agrega el punto final', () => {
      expect(conPunto('  Tema creado  ')).toBe('Tema creado.');
    });

    it('no duplica el signo final', () => {
      expect(conPunto('Listo.')).toBe('Listo.');
      expect(conPunto('¡Bienvenida!')).toBe('¡Bienvenida!');
    });
  });

  it('API_URL vale vacío por defecto (mismo origen)', () => {
    expect(TestBed.inject(API_URL)).toBe('');
  });
});
