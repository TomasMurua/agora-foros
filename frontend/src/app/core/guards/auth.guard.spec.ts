import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { iniciarSesionComo } from '../../../testing/http-prueba';
import { authGuard, invitadoGuard } from './auth.guard';

describe('Guards de sesión', () => {
  let router: Router;

  const ejecutar = (guard: typeof authGuard, url: string) =>
    TestBed.runInInjectionContext(() => guard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot));

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    router = TestBed.inject(Router);
  });

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  describe('authGuard', () => {
    it('sin sesión manda al login y recuerda a dónde iba', () => {
      const resultado = ejecutar(authGuard, '/temas/nuevo') as UrlTree;
      expect(router.serializeUrl(resultado)).toBe('/iniciar-sesion?volver=%2Ftemas%2Fnuevo');
    });

    it('con sesión deja pasar', () => {
      iniciarSesionComo('USUARIO');
      expect(ejecutar(authGuard, '/perfil')).toBeTrue();
    });
  });

  describe('invitadoGuard', () => {
    it('sin sesión deja entrar al login', () => {
      expect(ejecutar(invitadoGuard, '/iniciar-sesion')).toBeTrue();
    });

    it('con sesión manda al inicio', () => {
      iniciarSesionComo('ADMIN');
      const resultado = ejecutar(invitadoGuard, '/registro') as UrlTree;
      expect(router.serializeUrl(resultado)).toBe('/');
    });
  });
});
