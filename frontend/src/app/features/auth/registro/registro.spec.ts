import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthFacade } from '../../../core/facades/auth.facade';
import { Resultado, exito, fallo } from '../../../core/models/resultado.model';
import { Usuario } from '../../../core/models/usuario.model';
import { aUsuario } from '../../../core/repositories/usuario.repository';
import { NotificacionService } from '../../../core/services/notificacion.service';
import { usuarioDto } from '../../../../testing/datos-prueba';
import { esperar } from '../../../../testing/http-prueba';
import { Registro } from './registro';

describe('Registro', () => {
  const pedro = aUsuario(usuarioDto(6, 'pedro.perez', 'Pedro Pérez', 'USUARIO'));

  let fixture: ComponentFixture<Registro>;
  let el: HTMLElement;
  let auth: { registrar: jasmine.Spy };
  let notificaciones: jasmine.SpyObj<NotificacionService>;
  let router: Router;

  beforeEach(async () => {
    auth = { registrar: jasmine.createSpy('registrar').and.resolveTo(exito('Cuenta creada. ¡Bienvenido, Pedro!', pedro)) };
    notificaciones = jasmine.createSpyObj<NotificacionService>('NotificacionService', ['exito', 'error', 'resultado']);
    notificaciones.resultado.and.callFake((r) => r.ok);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthFacade, useValue: auth },
        { provide: NotificacionService, useValue: notificaciones },
      ],
    });
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(Registro);
    el = fixture.nativeElement;
    await fixture.whenStable();
  });

  function campo(id: string): HTMLInputElement {
    return el.querySelector<HTMLInputElement>(`#${id}`)!;
  }

  function escribir(id: string, valor: string): void {
    const input = campo(id);
    input.value = valor;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
  }

  async function enviar(): Promise<void> {
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await esperar();
    await fixture.whenStable();
  }

  function llenarValido(): void {
    escribir('r-nombre', 'Pedro Pérez');
    escribir('r-usuario', 'pedro.perez');
    escribir('r-correo', 'pedro.perez@correo.cl');
    escribir('r-password', 'Segura#2026');
    escribir('r-confirmacion', 'Segura#2026');
    campo('r-normas').click();
  }

  const botonCrear = () => el.querySelector<HTMLButtonElement>('button[type=submit]')!;

  it('con el formulario vacío pide revisar los campos, muestra los mensajes y no registra', async () => {
    await enviar();

    expect(notificaciones.error).toHaveBeenCalledOnceWith('Revisa los campos marcados en rojo.');
    expect(el.textContent).toContain('Este campo es obligatorio.');
    expect(el.textContent).toContain('Repite la contraseña para confirmarla.');
    expect(el.textContent).toContain('Debes aceptar las normas para crear tu cuenta.');
    for (const id of ['r-nombre', 'r-usuario', 'r-correo', 'r-password', 'r-confirmacion', 'r-normas']) {
      expect(campo(id).classList).withContext(id).toContain('is-invalid');
    }
    expect(botonCrear().disabled).toBeTrue();
    expect(auth.registrar).not.toHaveBeenCalled();
  });

  it('valida el formato del nombre, del nombre de usuario y del correo', async () => {
    escribir('r-nombre', 'Pedro 123');
    escribir('r-usuario', 'Pedro Pérez');
    escribir('r-correo', 'pedro@correo');
    await fixture.whenStable();

    expect(el.textContent).toContain('Usa solo letras y espacios (de 2 a 60 caracteres).');
    expect(el.textContent).toContain('Usa de 3 a 30 caracteres: minúsculas, números, punto o guion bajo.');
    expect(el.textContent).toContain('Ingresa un correo válido, por ejemplo nombre@dominio.cl.');
  });

  it('la contraseña no puede contener el nombre de usuario y se revisa otra vez al cambiarlo', async () => {
    escribir('r-usuario', 'pedro');
    escribir('r-password', 'Pedro#2026x');
    await fixture.whenStable();
    expect(el.textContent).toContain('La contraseña debe cumplir: no debe contener tu nombre de usuario.');
    expect(campo('r-password').classList).toContain('is-invalid');

    escribir('r-usuario', 'camila.diaz');
    await fixture.whenStable();
    expect(el.textContent).not.toContain('no debe contener tu nombre de usuario');
    expect(campo('r-password').classList).not.toContain('is-invalid');
  });

  it('avisa cuando la confirmación no coincide con la contraseña', async () => {
    escribir('r-password', 'Segura#2026');
    escribir('r-confirmacion', 'Segura#2027');
    await fixture.whenStable();

    expect(el.textContent).toContain('Las contraseñas no coinciden.');
    expect(campo('r-confirmacion').classList).toContain('is-invalid');
  });

  it('registra con los datos del formulario (sin la confirmación) y lleva al perfil', async () => {
    llenarValido();
    await enviar();

    expect(auth.registrar).toHaveBeenCalledOnceWith({
      nombreCompleto: 'Pedro Pérez',
      nombreUsuario: 'pedro.perez',
      correo: 'pedro.perez@correo.cl',
      password: 'Segura#2026',
    });
    expect(notificaciones.resultado).toHaveBeenCalledOnceWith(jasmine.objectContaining({ ok: true }));
    expect(notificaciones.error).not.toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledOnceWith(['/perfil']);
  });

  it('si el usuario o el correo ya existen muestra el error y se queda en el registro', async () => {
    auth.registrar.and.resolveTo(fallo('El nombre de usuario pedro.perez ya está registrado.'));
    llenarValido();
    await enviar();

    expect(notificaciones.resultado).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ ok: false, mensaje: 'El nombre de usuario pedro.perez ya está registrado.' }),
    );
    expect(router.navigate).not.toHaveBeenCalled();
    expect(botonCrear().disabled).toBeFalse();
  });

  it('mientras registra deshabilita el botón, muestra el spinner y no envía dos veces', async () => {
    let responder!: (r: Resultado<Usuario>) => void;
    auth.registrar.and.returnValue(new Promise<Resultado<Usuario>>((r) => (responder = r)));
    llenarValido();
    await enviar();

    expect(botonCrear().disabled).toBeTrue();
    expect(botonCrear().getAttribute('aria-busy')).toBe('true');
    expect(botonCrear().querySelector('.spinner-border')).not.toBeNull();

    await enviar();
    expect(auth.registrar).toHaveBeenCalledTimes(1);

    responder(exito('Cuenta creada.', pedro));
    await esperar();
    await fixture.whenStable();
    expect(botonCrear().querySelector('.spinner-border')).toBeNull();
    expect(router.navigate).toHaveBeenCalledOnceWith(['/perfil']);
  });

  it('el botón del ojo muestra las dos contraseñas a la vez', async () => {
    const ojo = el.querySelector<HTMLButtonElement>('.input-group button')!;
    expect(campo('r-password').type).toBe('password');
    expect(campo('r-confirmacion').type).toBe('password');

    ojo.click();
    await fixture.whenStable();
    expect(campo('r-password').type).toBe('text');
    expect(campo('r-confirmacion').type).toBe('text');
    expect(ojo.getAttribute('aria-label')).toBe('Ocultar contraseña');
  });

  it('la lista de requisitos marca las reglas que la contraseña ya cumple', async () => {
    escribir('r-password', 'abc');
    await fixture.whenStable();

    const cumplidas = Array.from(el.querySelectorAll('#reglas-registro li.cumple')).map((li) => li.textContent!.trim());
    expect(cumplidas.some((t) => t.startsWith('Al menos una letra minúscula'))).toBeTrue();
    expect(cumplidas.some((t) => t.startsWith('Al menos una letra mayúscula'))).toBeFalse();
  });
});
