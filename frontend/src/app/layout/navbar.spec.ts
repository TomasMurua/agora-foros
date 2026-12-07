import { Component, WritableSignal, computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthFacade } from '../core/facades/auth.facade';
import { ModeracionFacade } from '../core/facades/moderacion.facade';
import { Rol, Usuario } from '../core/models/usuario.model';
import { aUsuario } from '../core/repositories/usuario.repository';
import { NotificacionService } from '../core/services/notificacion.service';
import { USUARIOS_DTO } from '../../testing/datos-prueba';
import { Navbar } from './navbar';

@Component({ template: '' })
class PaginaVacia {}

describe('Navbar', () => {
  let fixture: ComponentFixture<Navbar>;
  let el: HTMLElement;
  let usuario: WritableSignal<Usuario | null>;
  let auth: Record<string, unknown> & { cerrarSesion: jasmine.Spy };
  let moderacion: { cantidadPendientes: WritableSignal<number> };
  let notificaciones: jasmine.SpyObj<NotificacionService>;
  let router: Router;

  function cuenta(rol: Rol): Usuario {
    return aUsuario(USUARIOS_DTO().find((u) => u.rol === rol)!);
  }

  beforeEach(async () => {
    usuario = signal<Usuario | null>(null);
    const rol = computed(() => usuario()?.rol ?? null);
    auth = {
      usuarioActual: usuario,
      esAdmin: computed(() => rol() === 'ADMIN'),
      esModerador: computed(() => rol() === 'MODERADOR' || rol() === 'ADMIN'),
      cerrarSesion: jasmine.createSpy('cerrarSesion'),
    };
    moderacion = { cantidadPendientes: signal(0) };
    notificaciones = jasmine.createSpyObj<NotificacionService>('NotificacionService', ['info']);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: PaginaVacia }]),
        { provide: AuthFacade, useValue: auth },
        { provide: ModeracionFacade, useValue: moderacion },
        { provide: NotificacionService, useValue: notificaciones },
      ],
    });
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(Navbar);
    el = fixture.nativeElement;
    await fixture.whenStable();
  });

  async function entrarComo(rol: Rol): Promise<void> {
    usuario.set(cuenta(rol));
    await fixture.whenStable();
  }

  /** Textos de los enlaces del menú principal. */
  const enlacesMenu = () => Array.from(el.querySelectorAll('.navbar-nav .nav-link')).map((a) => a.textContent!.replace(/\s+/g, ' ').trim());
  const enlacesCuenta = () => Array.from(el.querySelectorAll('.dropdown-menu a')).map((a) => a.getAttribute('href'));
  const botonCuenta = () => el.querySelector<HTMLButtonElement>('.btn-cuenta')!;
  const menuCuenta = () => el.querySelector('.dropdown-menu')!;

  describe('opciones según el rol', () => {
    it('sin sesión ofrece iniciar sesión y crear cuenta, sin opciones de moderación', () => {
      expect(enlacesMenu()).toEqual(['Inicio', 'Explorar', 'Normas']);
      const botones = Array.from(el.querySelectorAll('.d-flex.gap-2 a')).map((a) => a.getAttribute('href'));
      expect(botones).toEqual(['/iniciar-sesion', '/registro']);
      expect(el.querySelector('.btn-cuenta')).toBeNull();
    });

    it('un USUARIO ve su nombre, su rol y su menú de cuenta sin moderación ni administración', async () => {
      await entrarComo('USUARIO');

      expect(enlacesMenu()).toEqual(['Inicio', 'Explorar', 'Normas']);
      expect(botonCuenta().textContent).toContain('camila.diaz');
      expect(botonCuenta().textContent).toContain('Usuario');
      expect(enlacesCuenta()).toEqual(['/perfil', '/mis-temas', '/mis-reportes', '/perfil/editar']);
      expect(el.querySelector('a[href="/iniciar-sesion"]')).toBeNull();
      expect(el.querySelector('a[href="/temas/nuevo"]')).not.toBeNull();
    });

    it('un MODERADOR ve el panel de moderación con el contador de pendientes', async () => {
      moderacion.cantidadPendientes.set(3);
      await entrarComo('MODERADOR');

      expect(enlacesMenu()).toEqual(['Inicio', 'Explorar', 'Normas', 'Moderación 3 reportes pendientes']);
      expect(el.querySelector('.badge-pendientes')!.textContent).toContain('3');
      expect(enlacesCuenta()).toContain('/moderacion');
      expect(enlacesCuenta()).not.toContain('/admin/usuarios');
    });

    it('sin reportes pendientes no muestra el contador', async () => {
      await entrarComo('MODERADOR');

      expect(enlacesMenu()).toContain('Moderación');
      expect(el.querySelector('.badge-pendientes')).toBeNull();
    });

    it('un ADMIN ve moderación y todas las secciones de administración', async () => {
      await entrarComo('ADMIN');

      expect(enlacesMenu()).toEqual(['Inicio', 'Explorar', 'Normas', 'Moderación', 'Administración']);
      expect(botonCuenta().textContent).toContain('Administrador');
      expect(enlacesCuenta()).toEqual([
        '/perfil',
        '/mis-temas',
        '/mis-reportes',
        '/perfil/editar',
        '/moderacion',
        '/admin/usuarios',
        '/admin/categorias',
        '/admin/normas',
        '/admin/sanciones',
      ]);
    });
  });

  describe('búsqueda rápida', () => {
    let buscador: HTMLInputElement;

    beforeEach(() => {
      spyOn(router, 'navigate').and.resolveTo(true);
      buscador = el.querySelector<HTMLInputElement>('#busqueda-rapida')!;
    });

    async function buscar(texto: string): Promise<void> {
      buscador.value = texto;
      buscador.dispatchEvent(new Event('input'));
      el.querySelector('form')!.dispatchEvent(new Event('submit'));
      await fixture.whenStable();
    }

    it('va a explorar con el texto sin espacios y limpia el buscador', async () => {
      await buscar('  angular  ');

      expect(router.navigate).toHaveBeenCalledOnceWith(['/explorar'], { queryParams: { q: 'angular' } });
      expect(buscador.value).toBe('');
    });

    it('con el buscador vacío va a explorar sin filtro', async () => {
      await buscar('   ');

      expect(router.navigate).toHaveBeenCalledOnceWith(['/explorar'], { queryParams: {} });
    });
  });

  describe('menús desplegables', () => {
    it('el botón hamburguesa abre y cierra el menú principal', async () => {
      const hamburguesa = el.querySelector<HTMLButtonElement>('.navbar-toggler')!;
      const menu = el.querySelector('#menu-principal')!;
      expect(menu.classList).not.toContain('show');
      expect(hamburguesa.getAttribute('aria-expanded')).toBe('false');

      hamburguesa.click();
      await fixture.whenStable();
      expect(menu.classList).toContain('show');
      expect(hamburguesa.getAttribute('aria-expanded')).toBe('true');
      expect(hamburguesa.querySelector('.bi-x-lg')).not.toBeNull();

      hamburguesa.click();
      await fixture.whenStable();
      expect(menu.classList).not.toContain('show');
    });

    it('el menú de cuenta se abre con su botón y se cierra al hacer clic fuera', async () => {
      await entrarComo('USUARIO');
      botonCuenta().click();
      await fixture.whenStable();
      expect(menuCuenta().classList).toContain('show');
      expect(botonCuenta().getAttribute('aria-expanded')).toBe('true');

      // Un clic dentro del menú no lo cierra.
      menuCuenta().dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await fixture.whenStable();
      expect(menuCuenta().classList).toContain('show');

      document.body.click();
      await fixture.whenStable();
      expect(menuCuenta().classList).not.toContain('show');

      // Con el menú cerrado, otro clic fuera no cambia nada.
      document.body.click();
      await fixture.whenStable();
      expect(menuCuenta().classList).not.toContain('show');
    });

    it('al terminar una navegación cierra los dos menús', async () => {
      await entrarComo('USUARIO');
      el.querySelector<HTMLButtonElement>('.navbar-toggler')!.click();
      botonCuenta().click();
      await fixture.whenStable();
      expect(menuCuenta().classList).toContain('show');

      await router.navigateByUrl('/explorar');
      await fixture.whenStable();

      expect(menuCuenta().classList).not.toContain('show');
      expect(el.querySelector('#menu-principal')!.classList).not.toContain('show');
    });
  });

  it('cerrar sesión avisa y vuelve al inicio', async () => {
    spyOn(router, 'navigate').and.resolveTo(true);
    await entrarComo('USUARIO');
    const salir = Array.from(el.querySelectorAll<HTMLButtonElement>('.dropdown-menu button')).find((b) =>
      b.textContent!.includes('Cerrar sesión'),
    )!;
    salir.click();
    await fixture.whenStable();

    expect(auth.cerrarSesion).toHaveBeenCalledTimes(1);
    expect(notificaciones.info).toHaveBeenCalledOnceWith('Cerraste tu sesión. Vuelve pronto.');
    expect(router.navigate).toHaveBeenCalledOnceWith(['/']);
  });
});
