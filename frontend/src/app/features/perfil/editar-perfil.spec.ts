import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthFacade } from '../../core/facades/auth.facade';
import { Resultado, exito, fallo } from '../../core/models/resultado.model';
import { Usuario, colorAvatarPara } from '../../core/models/usuario.model';
import { aUsuario } from '../../core/repositories/usuario.repository';
import { NotificacionService } from '../../core/services/notificacion.service';
import { usuarioDto } from '../../../testing/datos-prueba';
import { esperar } from '../../../testing/http-prueba';
import { EditarPerfil } from './editar-perfil';

describe('EditarPerfil', () => {
  const camila = aUsuario(usuarioDto(3, 'camila.diaz', 'Camila Díaz', 'USUARIO'));

  let fixture: ComponentFixture<EditarPerfil>;
  let el: HTMLElement;
  let auth: { usuarioActual: WritableSignal<Usuario | null>; actualizarPerfil: jasmine.Spy; cambiarPassword: jasmine.Spy };
  let notificaciones: jasmine.SpyObj<NotificacionService>;

  beforeEach(() => {
    auth = {
      usuarioActual: signal<Usuario | null>(camila),
      actualizarPerfil: jasmine.createSpy('actualizarPerfil').and.resolveTo(exito('Perfil actualizado.', camila)),
      cambiarPassword: jasmine.createSpy('cambiarPassword').and.resolveTo(exito('Contraseña actualizada.')),
    };
    notificaciones = jasmine.createSpyObj<NotificacionService>('NotificacionService', ['exito', 'error', 'resultado']);
    notificaciones.resultado.and.callFake((r) => r.ok);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthFacade, useValue: auth },
        { provide: NotificacionService, useValue: notificaciones },
      ],
    });
  });

  async function crear(usuario: Usuario = camila): Promise<void> {
    auth.usuarioActual.set(usuario);
    fixture = TestBed.createComponent(EditarPerfil);
    el = fixture.nativeElement;
    await fixture.whenStable();
  }

  function campo(id: string): HTMLInputElement {
    return el.querySelector<HTMLInputElement>(`#${id}`)!;
  }

  function escribir(id: string, valor: string): void {
    const input = campo(id);
    input.value = valor;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
  }

  const formDatos = () => el.querySelectorAll('form')[0];
  const formPassword = () => el.querySelectorAll('form')[1];

  async function enviar(form: HTMLFormElement): Promise<void> {
    form.dispatchEvent(new Event('submit'));
    await esperar();
    await fixture.whenStable();
  }

  async function cambiarPassword(actual: string, nueva: string, confirmacion = nueva): Promise<void> {
    escribir('cp-actual', actual);
    escribir('cp-nueva', nueva);
    escribir('cp-confirmacion', confirmacion);
    await enviar(formPassword());
  }

  /** El navegador devuelve los colores como rgb(r, g, b). */
  function rgb(hex: string): string {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return `rgb(${r}, ${g}, ${b})`;
  }

  describe('datos personales', () => {
    it('carga el nombre y el correo de la cuenta y muestra el usuario sin poder editarlo', async () => {
      await crear();

      expect(campo('p-nombre').value).toBe('Camila Díaz');
      expect(campo('p-correo').value).toBe('camila.diaz@agoraforos.cl');
      expect(campo('p-usuario').value).toBe('camila.diaz');
      expect(campo('p-usuario').disabled).toBeTrue();
      expect(el.querySelector('.avatar')!.textContent!.trim()).toBe('CD');
    });

    it('usa el color de avatar que trae la cuenta', async () => {
      await crear({ ...camila, colorAvatar: '#123456' });

      expect(el.querySelector<HTMLElement>('.avatar')!.style.backgroundColor).toBe(rgb('#123456'));
    });

    it('si la cuenta no trae color lo calcula con el nombre de usuario', async () => {
      await crear({ ...camila, colorAvatar: '' });

      expect(el.querySelector<HTMLElement>('.avatar')!.style.backgroundColor).toBe(rgb(colorAvatarPara('camila.diaz')));
    });

    it('no guarda datos inválidos y muestra el mensaje de cada campo', async () => {
      await crear();
      escribir('p-nombre', '');
      escribir('p-correo', 'camila@correo');
      await enviar(formDatos());

      expect(formDatos().textContent).toContain('Este campo es obligatorio.');
      expect(formDatos().textContent).toContain('Ingresa un correo válido, por ejemplo nombre@dominio.cl.');
      expect(campo('p-nombre').classList).toContain('is-invalid');
      expect(formDatos().querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBeTrue();
      expect(auth.actualizarPerfil).not.toHaveBeenCalled();
    });

    it('un nombre guardado que ya no cumple las reglas se marca recién al intentar guardar', async () => {
      await crear({ ...camila, nombreCompleto: 'Camila_2026' });
      expect(campo('p-nombre').classList).not.toContain('is-invalid');

      await enviar(formDatos());
      expect(campo('p-nombre').classList).toContain('is-invalid');
      expect(formDatos().textContent).toContain('Usa solo letras y espacios (de 2 a 60 caracteres).');
      expect(auth.actualizarPerfil).not.toHaveBeenCalled();
    });

    it('guarda el nombre y el correo, avisa y deja el formulario limpio', async () => {
      await crear();
      escribir('p-nombre', 'Camila Rojas');
      await fixture.whenStable();
      // El avatar se actualiza mientras se escribe.
      expect(el.querySelector('.avatar')!.textContent!.trim()).toBe('CR');
      await enviar(formDatos());

      expect(auth.actualizarPerfil).toHaveBeenCalledOnceWith({
        nombreCompleto: 'Camila Rojas',
        correo: 'camila.diaz@agoraforos.cl',
      });
      expect(notificaciones.resultado).toHaveBeenCalledOnceWith(jasmine.objectContaining({ ok: true }));
      expect(fixture.componentInstance['formDatos'].pristine).toBeTrue();
      expect(fixture.componentInstance['enviadoDatos']()).toBeFalse();
    });

    it('si el correo ya lo usa otra cuenta muestra el error y conserva los cambios', async () => {
      auth.actualizarPerfil.and.resolveTo(fallo('El correo matias.soto@agoraforos.cl ya está registrado.'));
      await crear();
      escribir('p-correo', 'matias.soto@agoraforos.cl');
      await enviar(formDatos());

      expect(notificaciones.resultado).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({ ok: false, mensaje: 'El correo matias.soto@agoraforos.cl ya está registrado.' }),
      );
      expect(fixture.componentInstance['formDatos'].dirty).toBeTrue();
      expect(campo('p-correo').value).toBe('matias.soto@agoraforos.cl');
    });

    it('mientras guarda deshabilita el botón, muestra el spinner y no envía dos veces', async () => {
      let responder!: (r: Resultado<Usuario>) => void;
      auth.actualizarPerfil.and.returnValue(new Promise<Resultado<Usuario>>((r) => (responder = r)));
      await crear();
      await enviar(formDatos());

      const boton = formDatos().querySelector<HTMLButtonElement>('button[type=submit]')!;
      expect(boton.disabled).toBeTrue();
      expect(boton.querySelector('.spinner-border')).not.toBeNull();
      await enviar(formDatos());
      expect(auth.actualizarPerfil).toHaveBeenCalledTimes(1);

      responder(exito('Perfil actualizado.', camila));
      await esperar();
      await fixture.whenStable();
      expect(boton.disabled).toBeFalse();
      expect(boton.querySelector('.spinner-border')).toBeNull();
    });
  });

  describe('cambiar contraseña', () => {
    beforeEach(async () => {
      await crear();
    });

    it('con el formulario vacío pide la contraseña actual y no llama a la fachada', async () => {
      await enviar(formPassword());

      expect(formPassword().textContent).toContain('Ingresa tu contraseña actual.');
      expect(campo('cp-nueva').classList).toContain('is-invalid');
      expect(auth.cambiarPassword).not.toHaveBeenCalled();
    });

    it('la nueva contraseña no puede contener el nombre de usuario', async () => {
      await cambiarPassword('Usuario2026!', 'Camila.Diaz#1');

      expect(formPassword().textContent).toContain('La contraseña debe cumplir: no debe contener tu nombre de usuario.');
      expect(auth.cambiarPassword).not.toHaveBeenCalled();
    });

    it('avisa cuando la confirmación no coincide', async () => {
      await cambiarPassword('Usuario2026!', 'Nueva#2026', 'Nueva#2027');

      expect(formPassword().textContent).toContain('Las contraseñas no coinciden.');
      expect(campo('cp-confirmacion').classList).toContain('is-invalid');
      expect(auth.cambiarPassword).not.toHaveBeenCalled();
    });

    it('si la contraseña actual no es correcta muestra el error en el formulario', async () => {
      auth.cambiarPassword.and.resolveTo(fallo('La contraseña actual no es correcta.'));
      await cambiarPassword('Equivocada1!', 'Nueva#2026');

      expect(auth.cambiarPassword).toHaveBeenCalledOnceWith('Equivocada1!', 'Nueva#2026');
      expect(formPassword().querySelector('.alert-danger')!.textContent).toContain('La contraseña actual no es correcta.');
      expect(notificaciones.exito).not.toHaveBeenCalled();
    });

    it('cambia la contraseña, avisa y limpia el formulario y el error anterior', async () => {
      auth.cambiarPassword.and.resolveTo(fallo('La contraseña actual no es correcta.'));
      await cambiarPassword('Equivocada1!', 'Nueva#2026');
      auth.cambiarPassword.and.resolveTo(exito('Contraseña actualizada.'));
      await cambiarPassword('Usuario2026!', 'Nueva#2026');

      expect(auth.cambiarPassword).toHaveBeenCalledWith('Usuario2026!', 'Nueva#2026');
      expect(notificaciones.exito).toHaveBeenCalledOnceWith('Contraseña actualizada.');
      expect(formPassword().querySelector('.alert-danger')).toBeNull();
      expect(['cp-actual', 'cp-nueva', 'cp-confirmacion'].map((id) => campo(id).value)).toEqual(['', '', '']);
      expect(formPassword().querySelector('.is-invalid')).toBeNull();
      expect(formPassword().querySelector('.invalid-feedback')).toBeNull();
    });

    it('mientras cambia la contraseña deshabilita el botón y no envía dos veces', async () => {
      let responder!: (r: Resultado) => void;
      auth.cambiarPassword.and.returnValue(new Promise<Resultado>((r) => (responder = r)));
      await cambiarPassword('Usuario2026!', 'Nueva#2026');

      const boton = formPassword().querySelector<HTMLButtonElement>('button[type=submit]')!;
      expect(boton.disabled).toBeTrue();
      expect(boton.getAttribute('aria-busy')).toBe('true');
      await enviar(formPassword());
      expect(auth.cambiarPassword).toHaveBeenCalledTimes(1);

      responder(exito('Contraseña actualizada.'));
      await esperar();
      await fixture.whenStable();
      expect(boton.disabled).toBeFalse();
    });
  });
});
