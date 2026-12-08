import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { Rol } from '../models/usuario.model';
import { iniciarSesionComo } from '../../../testing/http-prueba';
import { rolGuard } from './rol.guard';

describe('rolGuard', () => {
  let router: Router;

  const ejecutar = (data: { roles?: Rol[] }, url = '/admin/usuarios') =>
    TestBed.runInInjectionContext(() =>
      rolGuard({ data } as unknown as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
    );
  const destino = (resultado: unknown) => router.serializeUrl(resultado as UrlTree);

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    router = TestBed.inject(Router);
  });

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('sin sesión manda al login y recuerda la ruta', () => {
    expect(destino(ejecutar({ roles: ['ADMIN'] }))).toBe('/iniciar-sesion?volver=%2Fadmin%2Fusuarios');
  });

  it('deja pasar a un ADMIN a una ruta de ADMIN', () => {
    iniciarSesionComo('ADMIN');
    expect(ejecutar({ roles: ['ADMIN'] })).toBeTrue();
  });

  it('deja pasar a MODERADOR y ADMIN al panel de moderación', () => {
    iniciarSesionComo('MODERADOR');
    expect(ejecutar({ roles: ['MODERADOR', 'ADMIN'] }, '/moderacion')).toBeTrue();
  });

  it('manda a acceso denegado si el rol no alcanza', () => {
    iniciarSesionComo('MODERADOR');
    expect(destino(ejecutar({ roles: ['ADMIN'] }))).toBe('/acceso-denegado');
  });

  it('un USUARIO no entra a moderación', () => {
    iniciarSesionComo('matias');
    expect(destino(ejecutar({ roles: ['MODERADOR', 'ADMIN'] }, '/moderacion'))).toBe('/acceso-denegado');
  });

  it('si la ruta no declara roles, basta con tener sesión', () => {
    iniciarSesionComo('USUARIO');
    expect(ejecutar({})).toBeTrue();
    expect(ejecutar({ roles: [] })).toBeTrue();
  });

  it('si la ruta no declara roles y no hay sesión, igual pide iniciar sesión', () => {
    expect(destino(ejecutar({}, '/perfil'))).toBe('/iniciar-sesion?volver=%2Fperfil');
  });
});
