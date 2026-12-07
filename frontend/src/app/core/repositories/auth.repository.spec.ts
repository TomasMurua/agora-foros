import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { USUARIOS_DTO, loginDto } from '../../../testing/datos-prueba';
import { fallar, peticionPendiente } from '../../../testing/http-prueba';
import { AuthRepository } from './auth.repository';

describe('AuthRepository', () => {
  let repo: AuthRepository;
  let http: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    repo = TestBed.inject(AuthRepository);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  describe('login', () => {
    it('envía POST /api/auth/login con usuario y contraseña y devuelve el token', async () => {
      const respuesta = loginDto(USUARIOS_DTO()[0]);
      const promesa = repo.login('admin', 'Admin2026!');

      const req = await peticionPendiente('POST', '/api/auth/login');
      expect(req.request.body).toEqual({ usuario: 'admin', password: 'Admin2026!' });
      req.flush(respuesta);

      expect(await promesa).toEqual(respuesta);
    });

    it('rechaza la promesa cuando las credenciales no sirven y no guarda nada', async () => {
      const promesa = repo.login('admin', 'mala');
      fallar(await peticionPendiente('POST', '/api/auth/login'), 401, 'Usuario o contraseña incorrectos');

      await expectAsync(promesa).toBeRejectedWith(jasmine.any(HttpErrorResponse));
      expect(repo.todos()).toEqual([]);
      expect(repo.cargado()).toBeFalse();
    });
  });

  describe('recuperación de contraseña', () => {
    it('solicitarRecuperacion envía el correo y devuelve el código en modo demo', async () => {
      const promesa = repo.solicitarRecuperacion('camila.diaz@agoraforos.cl');

      const req = await peticionPendiente('POST', '/api/auth/recuperacion');
      expect(req.request.body).toEqual({ correo: 'camila.diaz@agoraforos.cl' });
      req.flush({ mensaje: 'Te enviamos un código', codigo: '123456', expiraEn: '2026-12-07T12:15:00' });

      expect(await promesa).toEqual({
        mensaje: 'Te enviamos un código',
        codigo: '123456',
        expiraEn: '2026-12-07T12:15:00',
      });
    });

    it('verificarCodigo envía correo y código', async () => {
      const promesa = repo.verificarCodigo('camila.diaz@agoraforos.cl', '123456');

      const req = await peticionPendiente('POST', '/api/auth/recuperacion/verificar');
      expect(req.request.body).toEqual({ correo: 'camila.diaz@agoraforos.cl', codigo: '123456' });
      req.flush({ mensaje: 'Código correcto' });

      expect(await promesa).toEqual({ mensaje: 'Código correcto' });
    });

    it('verificarCodigo rechaza la promesa si el código no corresponde', async () => {
      const promesa = repo.verificarCodigo('camila.diaz@agoraforos.cl', '000000');
      fallar(await peticionPendiente('POST', '/api/auth/recuperacion/verificar'), 400, 'Código incorrecto');

      await expectAsync(promesa).toBeRejectedWith(jasmine.objectContaining({ status: 400 }));
    });

    it('restablecerPassword envía correo, código y la nueva contraseña', async () => {
      const promesa = repo.restablecerPassword('camila.diaz@agoraforos.cl', '123456', 'Nueva2026!');

      const req = await peticionPendiente('POST', '/api/auth/recuperacion/restablecer');
      expect(req.request.body).toEqual({
        correo: 'camila.diaz@agoraforos.cl',
        codigo: '123456',
        password: 'Nueva2026!',
      });
      req.flush({ mensaje: 'Contraseña actualizada' });

      expect(await promesa).toEqual({ mensaje: 'Contraseña actualizada' });
    });
  });
});
