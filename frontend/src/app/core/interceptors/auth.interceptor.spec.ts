import { HttpClient, HttpErrorResponse, HttpRequest, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of, throwError } from 'rxjs';
import { API_URL } from '../api/api';
import { SesionStore } from '../api/sesion.store';
import { fallar, iniciarSesionComo } from '../../../testing/http-prueba';
import { authInterceptor } from './auth.interceptor';

describe('authInterceptor', () => {
  let cliente: HttpClient;
  let http: HttpTestingController;
  let sesion: SesionStore;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()],
    });
    cliente = TestBed.inject(HttpClient);
    http = TestBed.inject(HttpTestingController);
    sesion = TestBed.inject(SesionStore);
  });

  afterEach(() => http.verify());

  /** Hace un GET y devuelve la promesa con la respuesta (o el error). */
  const pedir = (url: string) => firstValueFrom(cliente.get(url));

  describe('sin sesión', () => {
    it('deja la petición tal cual, sin Authorization', async () => {
      const respuesta = pedir('/api/temas');
      const req = http.expectOne('/api/temas');
      expect(req.request.headers.has('Authorization')).toBeFalse();
      req.flush({});
      await respuesta;
    });

    it('un 401 no toca la sesión (no había ninguna)', async () => {
      const respuesta = pedir('/api/usuarios/me');
      fallar(http.expectOne('/api/usuarios/me'), 401, 'No autenticado');
      await expectAsync(respuesta).toBeRejectedWith(jasmine.any(HttpErrorResponse));
      expect(sesion.sesion()).toBeNull();
    });
  });

  describe('con sesión', () => {
    beforeEach(() => iniciarSesionComo('camila'));

    it('agrega el token Bearer a las llamadas a /api', async () => {
      const respuesta = pedir('/api/temas');
      const req = http.expectOne('/api/temas');
      expect(req.request.headers.get('Authorization')).toBe('Bearer token-camila.diaz');
      req.flush({ _embedded: { temas: [] } });
      expect(await respuesta).toEqual({ _embedded: { temas: [] } });
    });

    it('no envía el token a otro dominio aunque la ruta tenga /api/', async () => {
      const respuesta = pedir('https://otro.test/api/comentarios');
      const req = http.expectOne('https://otro.test/api/comentarios');
      expect(req.request.headers.has('Authorization')).toBeFalse();
      req.flush({});
      await respuesta;
    });

    it('agrega el token cuando API_URL apunta a un dominio absoluto', async () => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(withInterceptors([authInterceptor])),
          provideHttpClientTesting(),
          { provide: API_URL, useValue: 'https://agora.test' },
        ],
      });
      iniciarSesionComo('camila');
      const otroCliente = TestBed.inject(HttpClient);
      const otroHttp = TestBed.inject(HttpTestingController);
      const respuesta = firstValueFrom(otroCliente.get('https://agora.test/api/comentarios'));
      const req = otroHttp.expectOne('https://agora.test/api/comentarios');
      expect(req.request.headers.get('Authorization')).toBe('Bearer token-camila.diaz');
      req.flush({});
      await respuesta;
      http = otroHttp;
    });

    it('no envía el token a /api/auth (login y recuperación)', async () => {
      const respuesta = firstValueFrom(cliente.post('/api/auth/login', { usuario: 'x', password: 'y' }));
      const req = http.expectOne('/api/auth/login');
      expect(req.request.headers.has('Authorization')).toBeFalse();
      req.flush({});
      await respuesta;
    });

    it('no envía el token a rutas que no son de la API', async () => {
      const respuesta = pedir('/assets/datos.json');
      const req = http.expectOne('/assets/datos.json');
      expect(req.request.headers.has('Authorization')).toBeFalse();
      req.flush({});
      await respuesta;
    });

    it('un 401 de una llamada con token cierra la sesión y deja pasar el error', async () => {
      const respuesta = pedir('/api/usuarios/me');
      fallar(http.expectOne('/api/usuarios/me'), 401, 'Token vencido');

      await expectAsync(respuesta).toBeRejectedWith(jasmine.objectContaining({ status: 401 }));
      expect(sesion.sesion()).toBeNull();
      expect(sessionStorage.getItem('agora.sesion')).toBeNull();
    });

    it('un 401 que llega después de un login nuevo no cierra la sesión nueva', async () => {
      const respuesta = pedir('/api/usuarios/me');
      const req = http.expectOne('/api/usuarios/me');
      iniciarSesionComo('matias');
      fallar(req, 401, 'Token vencido');

      await expectAsync(respuesta).toBeRejectedWith(jasmine.objectContaining({ status: 401 }));
      expect(sesion.token()).toBe('token-matias.soto');
    });

    it('un 401 del login (contraseña incorrecta) no cierra la sesión', async () => {
      const respuesta = firstValueFrom(cliente.post('/api/auth/login', {}));
      fallar(http.expectOne('/api/auth/login'), 401, 'Credenciales inválidas');

      await expectAsync(respuesta).toBeRejected();
      expect(sesion.token()).toBe('token-camila.diaz');
    });

    it('otros errores (403, 500) no cierran la sesión', async () => {
      const prohibido = pedir('/api/usuarios');
      fallar(http.expectOne('/api/usuarios'), 403, 'Sin permiso');
      await expectAsync(prohibido).toBeRejectedWith(jasmine.objectContaining({ status: 403 }));

      const caido = pedir('/api/temas');
      fallar(http.expectOne('/api/temas'), 500, 'Error interno');
      await expectAsync(caido).toBeRejectedWith(jasmine.objectContaining({ status: 500 }));

      expect(sesion.token()).toBe('token-camila.diaz');
    });

    it('un error que no es HTTP se propaga sin cerrar la sesión', async () => {
      const error = new Error('falló el siguiente interceptor');
      const resultado = TestBed.runInInjectionContext(() =>
        authInterceptor(new HttpRequest('GET', '/api/temas'), () => throwError(() => error)),
      );

      await expectAsync(firstValueFrom(resultado)).toBeRejectedWith(error);
      expect(sesion.token()).toBe('token-camila.diaz');
    });

    it('pasa al siguiente manejador la petición clonada con el encabezado', async () => {
      const original = new HttpRequest('GET', '/api/normas');
      let recibida: HttpRequest<unknown> | undefined;
      const resultado = TestBed.runInInjectionContext(() =>
        authInterceptor(original, (req) => {
          recibida = req;
          return of();
        }),
      );
      await firstValueFrom(resultado, { defaultValue: null });

      expect(recibida).not.toBe(original);
      expect(recibida?.headers.get('Authorization')).toBe('Bearer token-camila.diaz');
      expect(original.headers.has('Authorization')).toBeFalse();
    });
  });
});
