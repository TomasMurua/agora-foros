import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthFacade } from '../../core/facades/auth.facade';
import { ForoFacade } from '../../core/facades/foro.facade';
import { ResumenTema } from '../../core/models/foro.model';
import { Resultado, exito, fallo } from '../../core/models/resultado.model';
import { Usuario } from '../../core/models/usuario.model';
import { aUsuario } from '../../core/repositories/usuario.repository';
import { NotificacionService } from '../../core/services/notificacion.service';
import { temaDto, usuarioDto } from '../../../testing/datos-prueba';
import { esperar } from '../../../testing/http-prueba';
import { Perfil } from './perfil';

type Actividad = { temas: number; comentarios: number };

describe('Perfil', () => {
  const camila = aUsuario(usuarioDto(3, 'camila.diaz', 'Camila Díaz', 'USUARIO'));
  const admin = aUsuario(usuarioDto(1, 'admin', 'Administrador Ágora', 'ADMIN'));

  let fixture: ComponentFixture<Perfil>;
  let el: HTMLElement;
  let auth: { usuarioActual: WritableSignal<Usuario | null>; actividadDe: jasmine.Spy; eliminarCuenta: jasmine.Spy };
  let foro: { misTemas: WritableSignal<ResumenTema[]>; listo: WritableSignal<boolean> };
  let notificaciones: jasmine.SpyObj<NotificacionService>;
  let router: Router;

  function resumen(id: number): ResumenTema {
    return { tema: temaDto(id), categoria: undefined, comentarios: 1 };
  }

  beforeEach(() => {
    auth = {
      usuarioActual: signal<Usuario | null>(camila),
      actividadDe: jasmine.createSpy('actividadDe').and.resolveTo({ temas: 3, comentarios: 7 }),
      eliminarCuenta: jasmine.createSpy('eliminarCuenta').and.resolveTo(exito('Tu cuenta fue eliminada.')),
    };
    foro = { misTemas: signal<ResumenTema[]>([]), listo: signal(true) };
    notificaciones = jasmine.createSpyObj<NotificacionService>('NotificacionService', ['exito', 'error']);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthFacade, useValue: auth },
        { provide: ForoFacade, useValue: foro },
        { provide: NotificacionService, useValue: notificaciones },
      ],
    });
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
  });

  async function crear(): Promise<void> {
    fixture = TestBed.createComponent(Perfil);
    el = fixture.nativeElement;
    await estabilizar();
  }

  async function estabilizar(): Promise<void> {
    await fixture.whenStable();
    await esperar();
    await fixture.whenStable();
  }

  const cifras = () => Array.from(el.querySelectorAll('.cifra span')).map((s) => s.textContent!.trim());
  const modal = () => el.querySelector('app-modal');

  async function abrirModal(): Promise<void> {
    el.querySelector<HTMLButtonElement>('.zona-peligro button')!.click();
    await fixture.whenStable();
  }

  async function confirmarEliminacion(password: string): Promise<void> {
    const input = el.querySelector<HTMLInputElement>('#pe-password')!;
    input.value = password;
    input.dispatchEvent(new Event('input'));
    modal()!.querySelector('form')!.dispatchEvent(new Event('submit'));
    await estabilizar();
  }

  it('sin sesión no muestra el perfil ni pide la actividad', async () => {
    auth.usuarioActual.set(null);
    await crear();

    expect(el.querySelector('.cabecera-perfil')).toBeNull();
    expect(auth.actividadDe).not.toHaveBeenCalled();
    expect(fixture.componentInstance['actividad']()).toEqual({ temas: 0, comentarios: 0 });
  });

  it('muestra los datos de la cuenta y la actividad que cuenta la fachada', async () => {
    await crear();

    expect(el.querySelector('h1')!.textContent).toContain('Camila Díaz');
    expect(el.textContent).toContain('@camila.diaz');
    expect(el.querySelector('.datos-perfil')!.textContent).toContain('camila.diaz@agoraforos.cl');
    expect(el.querySelector('.datos-perfil')!.textContent).toContain('Usuario');
    expect(el.querySelector('.rol-badge')!.classList).toContain('rol-usuario');
    expect(auth.actividadDe).toHaveBeenCalledOnceWith(3);
    expect(cifras()).toEqual(['3', '7']);
  });

  it('muestra solo los cuatro temas más recientes', async () => {
    foro.misTemas.set([1, 2, 3, 4, 5].map(resumen));
    await crear();

    const tarjetas = el.querySelectorAll('app-tema-card');
    expect(tarjetas.length).toBe(4);
    expect(tarjetas[0].textContent).toContain('Tema de prueba 1');
    expect(el.textContent).not.toContain('Tema de prueba 5');
    expect(el.querySelector('app-estado-vacio')).toBeNull();
  });

  it('sin temas propios muestra el estado vacío con el enlace para publicar', async () => {
    await crear();

    const vacio = el.querySelector('app-estado-vacio')!;
    expect(vacio.textContent).toContain('Aún no publicas temas');
    expect(vacio.querySelector('a')!.getAttribute('href')).toBe('/temas/nuevo');
  });

  it('cuando se cierra la sesión deja la actividad en cero', async () => {
    await crear();
    auth.usuarioActual.set(null);
    await estabilizar();

    expect(fixture.componentInstance['actividad']()).toEqual({ temas: 0, comentarios: 0 });
    expect(el.querySelector('.cabecera-perfil')).toBeNull();
  });

  it('vuelve a contar al cambiar la sesión e ignora la respuesta atrasada de la sesión anterior', async () => {
    let responderCamila!: (a: Actividad) => void;
    auth.actividadDe.and.callFake((id: number) =>
      id === 3 ? new Promise<Actividad>((r) => (responderCamila = r)) : Promise.resolve({ temas: 1, comentarios: 2 }),
    );
    await crear();

    auth.usuarioActual.set(admin);
    await estabilizar();
    expect(cifras()).toEqual(['1', '2']);

    responderCamila({ temas: 9, comentarios: 9 });
    await estabilizar();
    expect(auth.actividadDe.calls.allArgs()).toEqual([[3], [1]]);
    expect(cifras()).toEqual(['1', '2']);
  });

  it('vuelve a contar cuando terminan de llegar los temas del foro', async () => {
    foro.listo.set(false);
    await crear();
    auth.actividadDe.and.resolveTo({ temas: 4, comentarios: 8 });

    foro.listo.set(true);
    await estabilizar();

    expect(auth.actividadDe).toHaveBeenCalledTimes(2);
    expect(cifras()).toEqual(['4', '8']);
  });

  describe('eliminar la cuenta', () => {
    beforeEach(async () => {
      await crear();
    });

    it('abre el modal con el nombre de usuario y lo cierra con Cancelar', async () => {
      expect(modal()).toBeNull();
      await abrirModal();
      expect(modal()!.textContent).toContain('Vas a eliminar la cuenta camila.diaz');

      const cancelar = Array.from(modal()!.querySelectorAll<HTMLButtonElement>('button')).find(
        (b) => b.textContent!.trim() === 'Cancelar',
      )!;
      cancelar.click();
      await fixture.whenStable();
      expect(modal()).toBeNull();
    });

    it('pide la contraseña antes de llamar a la fachada', async () => {
      await abrirModal();
      await confirmarEliminacion('');

      expect(modal()!.textContent).toContain('Escribe tu contraseña para confirmar.');
      expect(el.querySelector('#pe-password')!.classList).toContain('is-invalid');
      expect(modal()!.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBeTrue();
      expect(auth.eliminarCuenta).not.toHaveBeenCalled();
    });

    it('si la fachada rechaza la eliminación muestra el error dentro del modal', async () => {
      auth.eliminarCuenta.and.resolveTo(fallo('La contraseña no es correcta.'));
      await abrirModal();
      await confirmarEliminacion('Equivocada1!');

      expect(auth.eliminarCuenta).toHaveBeenCalledOnceWith('Equivocada1!');
      expect(modal()!.querySelector('.alert-danger')!.textContent).toContain('La contraseña no es correcta.');
      expect(notificaciones.exito).not.toHaveBeenCalled();
      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('elimina la cuenta, cierra el modal, avisa y vuelve al inicio', async () => {
      await abrirModal();
      await confirmarEliminacion('Usuario2026!');

      expect(auth.eliminarCuenta).toHaveBeenCalledOnceWith('Usuario2026!');
      expect(modal()).toBeNull();
      expect(notificaciones.exito).toHaveBeenCalledOnceWith('Tu cuenta fue eliminada.');
      expect(router.navigate).toHaveBeenCalledOnceWith(['/']);
    });

    it('al abrir de nuevo el modal empieza sin contraseña ni error', async () => {
      auth.eliminarCuenta.and.resolveTo(fallo('La contraseña no es correcta.'));
      await abrirModal();
      await confirmarEliminacion('Equivocada1!');
      modal()!.querySelector<HTMLButtonElement>('.btn-close')!.click();
      await fixture.whenStable();

      await abrirModal();
      expect(el.querySelector<HTMLInputElement>('#pe-password')!.value).toBe('');
      expect(modal()!.querySelector('.alert-danger')).toBeNull();
      expect(modal()!.querySelector('.invalid-feedback')).toBeNull();
    });

    it('mientras elimina deshabilita el botón y no envía dos veces', async () => {
      let responder!: (r: Resultado) => void;
      auth.eliminarCuenta.and.returnValue(new Promise<Resultado>((r) => (responder = r)));
      await abrirModal();
      await confirmarEliminacion('Usuario2026!');

      const boton = modal()!.querySelector<HTMLButtonElement>('button[type=submit]')!;
      expect(boton.disabled).toBeTrue();
      expect(boton.querySelector('.spinner-border')).not.toBeNull();
      modal()!.querySelector('form')!.dispatchEvent(new Event('submit'));
      await estabilizar();
      expect(auth.eliminarCuenta).toHaveBeenCalledTimes(1);

      responder(exito('Tu cuenta fue eliminada.'));
      await estabilizar();
      expect(modal()).toBeNull();
    });
  });
});
