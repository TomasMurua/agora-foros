import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthFacade } from '../../../core/facades/auth.facade';
import { Resultado, exito, fallo } from '../../../core/models/resultado.model';
import { Usuario } from '../../../core/models/usuario.model';
import { aUsuario } from '../../../core/repositories/usuario.repository';
import { NotificacionService } from '../../../core/services/notificacion.service';
import { usuarioDto } from '../../../../testing/datos-prueba';
import { esperar } from '../../../../testing/http-prueba';
import { Login } from './login';

describe('Login', () => {
  const camila = aUsuario(usuarioDto(3, 'camila.diaz', 'Camila Díaz', 'USUARIO'));

  let fixture: ComponentFixture<Login>;
  let el: HTMLElement;
  let auth: { iniciarSesion: jasmine.Spy };
  let notificaciones: jasmine.SpyObj<NotificacionService>;
  let router: Router;

  beforeEach(async () => {
    auth = { iniciarSesion: jasmine.createSpy('iniciarSesion').and.resolveTo(exito('Hola de nuevo, Camila.', camila)) };
    notificaciones = jasmine.createSpyObj<NotificacionService>('NotificacionService', ['exito', 'error']);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthFacade, useValue: auth },
        { provide: NotificacionService, useValue: notificaciones },
      ],
    });
    router = TestBed.inject(Router);
    spyOn(router, 'navigateByUrl').and.resolveTo(true);
    fixture = TestBed.createComponent(Login);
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

  async function ingresarComo(identificador: string, password: string): Promise<void> {
    escribir('l-identificador', identificador);
    escribir('l-password', password);
    await enviar();
  }

  const botonEntrar = () => el.querySelector<HTMLButtonElement>('button[type=submit]')!;
  const alerta = () => el.querySelector('.alert-danger');

  it('muestra las tres cuentas de prueba y empieza sin errores', () => {
    const cuentas = Array.from(el.querySelectorAll('.cuentas-demo button')).map((b) =>
      b.textContent!.replace(/\s+/g, ' ').trim(),
    );
    expect(cuentas).toEqual(['admin · Administrador', 'moderador · Moderador', 'camila.diaz · Usuario']);
    expect(botonEntrar().disabled).toBeFalse();
    expect(alerta()).toBeNull();
    expect(el.querySelector('.invalid-feedback')).toBeNull();
  });

  it('con el formulario vacío marca los campos, muestra los mensajes y no llama a la fachada', async () => {
    await enviar();

    expect(el.textContent).toContain('Ingresa tu nombre de usuario o tu correo.');
    expect(el.textContent).toContain('Ingresa tu contraseña.');
    expect(campo('l-identificador').classList).toContain('is-invalid');
    expect(campo('l-password').classList).toContain('is-invalid');
    expect(botonEntrar().disabled).toBeTrue();
    expect(auth.iniciarSesion).not.toHaveBeenCalled();
  });

  it('valida el largo mínimo del identificador y rechaza uno con solo espacios', async () => {
    escribir('l-identificador', 'ab');
    await fixture.whenStable();
    expect(el.textContent).toContain('Debe tener al menos 3 caracteres.');
    expect(campo('l-identificador').classList).toContain('is-invalid');

    escribir('l-identificador', '    ');
    await fixture.whenStable();
    expect(el.textContent).toContain('El texto no puede tener solo espacios.');
  });

  it('al elegir una cuenta de prueba llena el formulario y borra el error anterior', async () => {
    auth.iniciarSesion.and.resolveTo(fallo('Usuario o contraseña incorrectos.'));
    await ingresarComo('nadie', 'mala');
    expect(alerta()?.textContent).toContain('Usuario o contraseña incorrectos.');

    el.querySelectorAll<HTMLButtonElement>('.cuentas-demo button')[1].click();
    await fixture.whenStable();

    expect(campo('l-identificador').value).toBe('moderador');
    expect(campo('l-password').value).toBe('Moder2026!');
    expect(alerta()).toBeNull();
  });

  it('inicia sesión con el identificador sin espacios, avisa y vuelve al inicio', async () => {
    await ingresarComo('  camila.diaz  ', 'Usuario2026!');

    expect(auth.iniciarSesion).toHaveBeenCalledOnceWith('camila.diaz', 'Usuario2026!');
    expect(notificaciones.exito).toHaveBeenCalledOnceWith('Hola de nuevo, Camila.');
    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/');
    expect(alerta()).toBeNull();
  });

  it('después del login vuelve a la ruta interna que llegó en ?volver', async () => {
    fixture.componentRef.setInput('volver', '/temas/3');
    await ingresarComo('camila.diaz', 'Usuario2026!');

    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/temas/3');
  });

  for (const externo of ['//sitio-externo.com/robar', 'https://sitio-externo.com']) {
    it(`ignora un ?volver que sale del sitio (${externo}) y va al inicio`, async () => {
      fixture.componentRef.setInput('volver', externo);
      await ingresarComo('camila.diaz', 'Usuario2026!');

      expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/');
    });
  }

  it('muestra el error del backend y no navega si el login falla', async () => {
    auth.iniciarSesion.and.resolveTo(fallo('Usuario o contraseña incorrectos.'));
    await ingresarComo('camila.diaz', 'Equivocada1!');

    expect(alerta()?.textContent).toContain('Usuario o contraseña incorrectos.');
    expect(notificaciones.exito).not.toHaveBeenCalled();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
    expect(botonEntrar().disabled).toBeFalse();
  });

  it('mientras espera la respuesta deshabilita el botón, muestra el spinner y no envía dos veces', async () => {
    let responder!: (r: Resultado<Usuario>) => void;
    auth.iniciarSesion.and.returnValue(new Promise<Resultado<Usuario>>((r) => (responder = r)));

    await ingresarComo('camila.diaz', 'Usuario2026!');
    expect(botonEntrar().disabled).toBeTrue();
    expect(botonEntrar().getAttribute('aria-busy')).toBe('true');
    expect(botonEntrar().querySelector('.spinner-border')).not.toBeNull();

    await enviar();
    expect(auth.iniciarSesion).toHaveBeenCalledTimes(1);

    responder(exito('Hola de nuevo, Camila.', camila));
    await esperar();
    await fixture.whenStable();
    expect(botonEntrar().disabled).toBeFalse();
    expect(botonEntrar().querySelector('.spinner-border')).toBeNull();
    expect(router.navigateByUrl).toHaveBeenCalledTimes(1);
  });

  it('el botón del ojo muestra y oculta la contraseña', async () => {
    const ojo = el.querySelector<HTMLButtonElement>('.input-group button')!;
    expect(campo('l-password').type).toBe('password');
    expect(ojo.getAttribute('aria-label')).toBe('Mostrar contraseña');

    ojo.click();
    await fixture.whenStable();
    expect(campo('l-password').type).toBe('text');
    expect(ojo.getAttribute('aria-label')).toBe('Ocultar contraseña');

    ojo.click();
    await fixture.whenStable();
    expect(campo('l-password').type).toBe('password');
  });
});
