import { TestBed } from '@angular/core/testing';
import { aUsuario } from '../repositories/usuario.repository';
import { USUARIOS_DTO } from '../../../testing/datos-prueba';
import { Sesion, SesionStore } from './sesion.store';

const CLAVE = 'agora.sesion';

function sesionDe(nombreUsuario: string, expiraEn = '2099-01-01T00:00:00Z'): Sesion {
  const dto = USUARIOS_DTO().find((u) => u.nombreUsuario === nombreUsuario)!;
  return { token: `token-${nombreUsuario}`, expiraEn, usuario: aUsuario(dto) };
}

/** Deja una sesión en sessionStorage como si viniera de una visita anterior. */
function guardarAntes(valor: unknown): void {
  sessionStorage.setItem(CLAVE, typeof valor === 'string' ? valor : JSON.stringify(valor));
}

describe('SesionStore', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  describe('al crearse', () => {
    it('parte sin sesión si no hay nada guardado', () => {
      const store = TestBed.inject(SesionStore);
      expect(store.sesion()).toBeNull();
      expect(store.usuario()).toBeNull();
      expect(store.token()).toBeNull();
    });

    it('recupera la sesión vigente que quedó en sessionStorage', () => {
      const guardada = sesionDe('camila.diaz');
      guardarAntes(guardada);

      const store = TestBed.inject(SesionStore);

      expect(store.sesion()).toEqual(guardada);
      expect(store.usuario()?.nombreUsuario).toBe('camila.diaz');
      expect(store.token()).toBe('token-camila.diaz');
    });

    it('descarta y borra una sesión guardada que ya venció', () => {
      guardarAntes(sesionDe('camila.diaz', '2020-01-01T00:00:00Z'));

      const store = TestBed.inject(SesionStore);

      expect(store.sesion()).toBeNull();
      expect(sessionStorage.getItem(CLAVE)).toBeNull();
    });

    it('descarta una sesión guardada sin token o sin usuario', () => {
      guardarAntes({ ...sesionDe('admin'), token: '' });
      expect(TestBed.inject(SesionStore).sesion()).toBeNull();
      expect(sessionStorage.getItem(CLAVE)).toBeNull();

      TestBed.resetTestingModule();
      guardarAntes({ token: 'abc', expiraEn: '2099-01-01T00:00:00Z' });
      expect(TestBed.inject(SesionStore).sesion()).toBeNull();
      expect(sessionStorage.getItem(CLAVE)).toBeNull();
    });

    it('descarta y borra un valor guardado que no es JSON válido', () => {
      guardarAntes('{esto no es json');
      expect(TestBed.inject(SesionStore).sesion()).toBeNull();
      expect(sessionStorage.getItem(CLAVE)).toBeNull();
    });

    it('trata como vencida una sesión con fecha de vencimiento inválida', () => {
      guardarAntes({ token: 'abc', expiraEn: 'mañana', usuario: { id: 1 } });
      expect(TestBed.inject(SesionStore).sesion()).toBeNull();
      expect(sessionStorage.getItem(CLAVE)).toBeNull();
    });

    it('parte sin sesión si sessionStorage no se puede leer', () => {
      spyOn(Storage.prototype, 'getItem').and.throwError('bloqueado');
      expect(TestBed.inject(SesionStore).sesion()).toBeNull();
    });
  });

  describe('abrir', () => {
    it('deja la sesión en los signals y la guarda en sessionStorage', () => {
      const store = TestBed.inject(SesionStore);
      const sesion = sesionDe('moderador');

      store.abrir(sesion);

      expect(store.sesion()).toEqual(sesion);
      expect(store.usuario()?.rol).toBe('MODERADOR');
      expect(store.token()).toBe('token-moderador');
      expect(JSON.parse(sessionStorage.getItem(CLAVE)!)).toEqual(sesion);
    });

    it('mantiene la sesión en memoria aunque sessionStorage no permita escribir', () => {
      spyOn(Storage.prototype, 'setItem').and.throwError('cuota llena');
      const store = TestBed.inject(SesionStore);

      store.abrir(sesionDe('admin'));

      expect(store.token()).toBe('token-admin');
    });
  });

  describe('actualizarUsuario', () => {
    it('cambia los datos de la cuenta y conserva el token', () => {
      const store = TestBed.inject(SesionStore);
      store.abrir(sesionDe('camila.diaz'));
      const editado = { ...store.usuario()!, nombreCompleto: 'Camila Díaz Rojas' };

      store.actualizarUsuario(editado);

      expect(store.usuario()?.nombreCompleto).toBe('Camila Díaz Rojas');
      expect(store.token()).toBe('token-camila.diaz');
      expect(JSON.parse(sessionStorage.getItem(CLAVE)!).usuario.nombreCompleto).toBe('Camila Díaz Rojas');
    });

    it('no abre una sesión si no había ninguna', () => {
      const store = TestBed.inject(SesionStore);

      store.actualizarUsuario(aUsuario(USUARIOS_DTO()[2]));

      expect(store.sesion()).toBeNull();
      expect(sessionStorage.getItem(CLAVE)).toBeNull();
    });
  });

  describe('cerrar', () => {
    it('limpia los signals y borra la sesión guardada', () => {
      const store = TestBed.inject(SesionStore);
      store.abrir(sesionDe('admin'));

      store.cerrar();

      expect(store.sesion()).toBeNull();
      expect(store.usuario()).toBeNull();
      expect(store.token()).toBeNull();
      expect(sessionStorage.getItem(CLAVE)).toBeNull();
    });

    it('cierra la sesión en memoria aunque sessionStorage falle al borrar', () => {
      const store = TestBed.inject(SesionStore);
      store.abrir(sesionDe('admin'));
      spyOn(Storage.prototype, 'removeItem').and.throwError('bloqueado');

      store.cerrar();

      expect(store.sesion()).toBeNull();
    });
  });
});
