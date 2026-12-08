import { TestBed } from '@angular/core/testing';
import { ConfirmacionService, PeticionConfirmacion } from './confirmacion.service';

describe('ConfirmacionService', () => {
  let servicio: ConfirmacionService;
  const peticion: PeticionConfirmacion = {
    titulo: 'Eliminar tema',
    mensaje: '¿Seguro que quieres eliminar este tema?',
    textoConfirmar: 'Eliminar',
    peligro: true,
  };

  beforeEach(() => {
    sessionStorage.clear();
    servicio = TestBed.inject(ConfirmacionService);
  });

  it('parte sin diálogo activo', () => {
    expect(servicio.activa()).toBeNull();
  });

  it('confirmar deja la petición activa para que el diálogo la muestre', () => {
    void servicio.confirmar(peticion);
    expect(servicio.activa()).toEqual(jasmine.objectContaining(peticion));
  });

  it('resuelve true cuando la persona confirma y cierra el diálogo', async () => {
    const respuesta = servicio.confirmar(peticion);
    servicio.responder(true);

    expect(await respuesta).toBeTrue();
    expect(servicio.activa()).toBeNull();
  });

  it('resuelve false cuando la persona cancela', async () => {
    const respuesta = servicio.confirmar({ titulo: 'Cerrar sesión', mensaje: '¿Salir?' });
    servicio.responder(false);

    expect(await respuesta).toBeFalse();
    expect(servicio.activa()).toBeNull();
  });

  it('responder sin un diálogo activo no hace nada', () => {
    expect(() => servicio.responder(true)).not.toThrow();
    expect(servicio.activa()).toBeNull();
  });

  it('una confirmación nueva cancela la que estaba abierta', async () => {
    const primera = servicio.confirmar(peticion);
    const segunda = servicio.confirmar({ titulo: 'Banear', mensaje: '¿Banear el comentario?' });

    expect(await primera).toBeFalse();
    expect(servicio.activa()?.titulo).toBe('Banear');

    servicio.responder(true);
    expect(await segunda).toBeTrue();
  });
});
