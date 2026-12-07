import { WritableSignal, computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { AuthFacade } from './core/facades/auth.facade';
import { ForoFacade } from './core/facades/foro.facade';
import { ModeracionFacade } from './core/facades/moderacion.facade';
import { exito, fallo } from './core/models/resultado.model';
import { Usuario } from './core/models/usuario.model';
import { aUsuario } from './core/repositories/usuario.repository';
import { Aviso, NotificacionService } from './core/services/notificacion.service';
import { USUARIOS_DTO } from '../testing/datos-prueba';
import { esperar } from '../testing/http-prueba';

describe('App', () => {
  const [admin, moderador, camila, matias] = USUARIOS_DTO().map(aUsuario);

  let fixture: ComponentFixture<App>;
  let el: HTMLElement;
  let usuario: WritableSignal<Usuario | null>;
  let foro: { errorCarga: WritableSignal<string | null>; recargar: jasmine.Spy };
  let moderacion: { cantidadPendientes: WritableSignal<number>; recargar: jasmine.Spy };
  let notificaciones: jasmine.SpyObj<NotificacionService>;

  beforeEach(() => {
    usuario = signal<Usuario | null>(null);
    const rol = computed(() => usuario()?.rol ?? null);
    const auth = {
      usuarioActual: usuario,
      rol,
      estaAutenticado: computed(() => usuario() !== null),
      esAdmin: computed(() => rol() === 'ADMIN'),
      esModerador: computed(() => rol() === 'MODERADOR' || rol() === 'ADMIN'),
      cerrarSesion: jasmine.createSpy('cerrarSesion'),
    };
    foro = {
      errorCarga: signal<string | null>(null),
      recargar: jasmine.createSpy('foro.recargar').and.resolveTo(exito('Datos del foro actualizados.')),
    };
    moderacion = {
      cantidadPendientes: signal(0),
      recargar: jasmine.createSpy('moderacion.recargar').and.resolveTo(exito('Datos de moderación actualizados.')),
    };
    notificaciones = jasmine.createSpyObj<NotificacionService>('NotificacionService', ['error', 'info', 'cerrar'], {
      avisos: signal<Aviso[]>([]),
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthFacade, useValue: auth },
        { provide: ForoFacade, useValue: foro },
        { provide: ModeracionFacade, useValue: moderacion },
        { provide: NotificacionService, useValue: notificaciones },
      ],
    });
  });

  async function crear(): Promise<void> {
    fixture = TestBed.createComponent(App);
    el = fixture.nativeElement;
    await estabilizar();
  }

  async function estabilizar(): Promise<void> {
    await fixture.whenStable();
    await esperar();
    await fixture.whenStable();
  }

  const avisoCarga = () => el.querySelector('.alert-warning');

  it('arma el layout y al abrir la aplicación pide los datos del foro y de moderación', async () => {
    await crear();

    expect(el.querySelector('app-navbar')).not.toBeNull();
    expect(el.querySelector('main#contenido router-outlet')).not.toBeNull();
    expect(el.querySelector('app-pie')).not.toBeNull();
    expect(el.querySelector('a.saltar-contenido')!.getAttribute('href')).toBe('#contenido');
    expect(foro.recargar).toHaveBeenCalledTimes(1);
    expect(moderacion.recargar).toHaveBeenCalledTimes(1);
    expect(notificaciones.error).not.toHaveBeenCalled();
    expect(avisoCarga()).toBeNull();
  });

  it('vuelve a pedir los datos cada vez que cambia el rol de la sesión', async () => {
    await crear();

    usuario.set(moderador);
    await estabilizar();
    expect(foro.recargar).toHaveBeenCalledTimes(2);
    expect(moderacion.recargar).toHaveBeenCalledTimes(2);

    usuario.set(admin);
    await estabilizar();
    usuario.set(null);
    await estabilizar();
    expect(foro.recargar).toHaveBeenCalledTimes(4);
    expect(moderacion.recargar).toHaveBeenCalledTimes(4);
  });

  it('si cambia la cuenta vuelve a pedir los datos aunque el rol sea el mismo', async () => {
    usuario.set(camila);
    await crear();

    usuario.set(matias);
    await estabilizar();

    expect(foro.recargar).toHaveBeenCalledTimes(2);
    expect(moderacion.recargar).toHaveBeenCalledTimes(2);
    expect(foro.recargar).toHaveBeenCalledWith(true);
  });

  it('editar el perfil de la misma cuenta no vuelve a pedir los datos', async () => {
    usuario.set(camila);
    await crear();

    usuario.set({ ...camila, nombreCompleto: 'Camila Díaz Rojas' });
    await estabilizar();

    expect(foro.recargar).toHaveBeenCalledTimes(1);
  });

  it('si falla la carga del foro avisa con el mensaje del backend', async () => {
    foro.recargar.and.resolveTo(fallo('No se pudo conectar con ms-foro.'));
    await crear();

    expect(notificaciones.error).toHaveBeenCalledOnceWith('No se pudo conectar con ms-foro.');
  });

  it('si falla la carga de moderación avisa con su mensaje', async () => {
    moderacion.recargar.and.resolveTo(fallo('No se pudo conectar con ms-moderacion.'));
    await crear();

    expect(notificaciones.error).toHaveBeenCalledOnceWith('No se pudo conectar con ms-moderacion.');
  });

  it('si fallan las dos cargas muestra un solo aviso, el del foro', async () => {
    foro.recargar.and.resolveTo(fallo('No se pudo conectar con ms-foro.'));
    moderacion.recargar.and.resolveTo(fallo('No se pudo conectar con ms-moderacion.'));
    await crear();

    expect(notificaciones.error).toHaveBeenCalledOnceWith('No se pudo conectar con ms-foro.');
  });

  it('cuando el foro no cargó muestra el aviso y Reintentar vuelve a pedir los datos', async () => {
    await crear();
    foro.errorCarga.set('Sin conexión con el servidor.');
    await estabilizar();

    expect(avisoCarga()!.textContent).toContain('No pudimos cargar el foro. Sin conexión con el servidor.');
    const reintentar = avisoCarga()!.querySelector<HTMLButtonElement>('button')!;
    expect(reintentar.textContent!.trim()).toBe('Reintentar');

    // Como la fachada real, recargar() borra el error antes de pedir los datos.
    foro.recargar.and.callFake(async () => {
      foro.errorCarga.set(null);
      return exito('Datos del foro actualizados.');
    });
    reintentar.click();
    await estabilizar();
    expect(foro.recargar).toHaveBeenCalledWith(false);

    expect(foro.recargar).toHaveBeenCalledTimes(2);
    expect(moderacion.recargar).toHaveBeenCalledTimes(2);
    expect(avisoCarga()).toBeNull();
  });
});
