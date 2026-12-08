import { TestBed } from '@angular/core/testing';
import { exito, fallo } from '../models/resultado.model';
import { NotificacionService } from './notificacion.service';

describe('NotificacionService', () => {
  let servicio: NotificacionService;

  beforeEach(() => {
    sessionStorage.clear();
    jasmine.clock().install();
    servicio = TestBed.inject(NotificacionService);
  });

  afterEach(() => jasmine.clock().uninstall());

  const mensajes = () => servicio.avisos().map((a) => a.mensaje);

  it('parte sin avisos', () => {
    expect(servicio.avisos()).toEqual([]);
  });

  it('agrega avisos de éxito, error e información con ids distintos', () => {
    servicio.exito('Tema publicado.');
    servicio.error('No se pudo guardar.');
    servicio.info('Sesión cerrada.');

    const avisos = servicio.avisos();
    expect(avisos.map((a) => a.tipo)).toEqual(['exito', 'error', 'info']);
    expect(mensajes()).toEqual(['Tema publicado.', 'No se pudo guardar.', 'Sesión cerrada.']);
    expect(new Set(avisos.map((a) => a.id)).size).toBe(3);
  });

  it('muestra como máximo cuatro avisos y descarta los más antiguos', () => {
    ['uno', 'dos', 'tres', 'cuatro', 'cinco'].forEach((m) => servicio.info(m));
    expect(mensajes()).toEqual(['dos', 'tres', 'cuatro', 'cinco']);
  });

  it('cierra solo los avisos de éxito e información a los 4,5 segundos', () => {
    servicio.exito('Listo.');
    servicio.info('Dato.');

    jasmine.clock().tick(4499);
    expect(servicio.avisos().length).toBe(2);

    jasmine.clock().tick(1);
    expect(servicio.avisos()).toEqual([]);
  });

  it('deja los errores más tiempo en pantalla (6,5 segundos)', () => {
    servicio.error('Falló.');

    jasmine.clock().tick(4500);
    expect(mensajes()).toEqual(['Falló.']);

    jasmine.clock().tick(2000);
    expect(servicio.avisos()).toEqual([]);
  });

  it('cerrar quita el aviso de inmediato y el temporizador posterior no afecta a los demás', () => {
    servicio.exito('Primero.');
    const primero = servicio.avisos()[0].id;
    jasmine.clock().tick(1000);
    servicio.exito('Segundo.');

    servicio.cerrar(primero);
    expect(mensajes()).toEqual(['Segundo.']);

    jasmine.clock().tick(3500);
    expect(mensajes()).toEqual(['Segundo.']);
  });

  it('cerrar con un id que no existe no cambia nada', () => {
    servicio.info('Hola.');
    servicio.cerrar(999);
    expect(mensajes()).toEqual(['Hola.']);
  });

  describe('resultado', () => {
    it('muestra un Resultado exitoso como éxito y devuelve true', () => {
      expect(servicio.resultado(exito('Cambios guardados.'))).toBeTrue();
      expect(servicio.avisos()[0]).toEqual(jasmine.objectContaining({ tipo: 'exito', mensaje: 'Cambios guardados.' }));
    });

    it('muestra un Resultado fallido como error y devuelve false', () => {
      expect(servicio.resultado(fallo('No tienes permiso.'))).toBeFalse();
      expect(servicio.avisos()[0]).toEqual(jasmine.objectContaining({ tipo: 'error', mensaje: 'No tienes permiso.' }));
    });
  });
});
