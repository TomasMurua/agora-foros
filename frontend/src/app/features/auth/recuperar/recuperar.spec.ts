import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthFacade, SolicitudRecuperacion } from '../../../core/facades/auth.facade';
import { Resultado, exito, fallo } from '../../../core/models/resultado.model';
import { NotificacionService } from '../../../core/services/notificacion.service';
import { esperar } from '../../../../testing/http-prueba';
import { Recuperar } from './recuperar';

describe('Recuperar', () => {
  const CORREO = 'camila.diaz@agoraforos.cl';
  const MENSAJE_ENVIO = 'Te enviamos un código de verificación a tu correo.';

  let fixture: ComponentFixture<Recuperar>;
  let el: HTMLElement;
  let auth: { solicitarRecuperacion: jasmine.Spy; verificarCodigo: jasmine.Spy; restablecerPassword: jasmine.Spy };
  let notificaciones: jasmine.SpyObj<NotificacionService>;
  let router: Router;

  beforeEach(async () => {
    auth = {
      solicitarRecuperacion: jasmine
        .createSpy('solicitarRecuperacion')
        .and.resolveTo(exito<SolicitudRecuperacion>(MENSAJE_ENVIO, { mensaje: MENSAJE_ENVIO, codigo: '482913' })),
      verificarCodigo: jasmine.createSpy('verificarCodigo').and.resolveTo(exito('Código verificado. Elige tu nueva contraseña.')),
      restablecerPassword: jasmine.createSpy('restablecerPassword').and.resolveTo(exito('Tu contraseña se actualizó. Ya puedes iniciar sesión.')),
    };
    notificaciones = jasmine.createSpyObj<NotificacionService>('NotificacionService', ['exito', 'error']);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthFacade, useValue: auth },
        { provide: NotificacionService, useValue: notificaciones },
      ],
    });
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(Recuperar);
    el = fixture.nativeElement;
    await fixture.whenStable();
  });

  function campo(id: string): HTMLInputElement | null {
    return el.querySelector<HTMLInputElement>(`#${id}`);
  }

  function escribir(id: string, valor: string): void {
    const input = campo(id)!;
    input.value = valor;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
  }

  async function enviar(): Promise<void> {
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await esperar();
    await fixture.whenStable();
  }

  async function pedirCodigo(correo = CORREO): Promise<void> {
    escribir('rc-correo', correo);
    await enviar();
  }

  async function verificarCodigo(codigo = '482913'): Promise<void> {
    escribir('rc-codigo', codigo);
    await enviar();
  }

  async function nuevaPassword(password: string, confirmacion = password): Promise<void> {
    escribir('rc-password', password);
    escribir('rc-confirmacion', confirmacion);
    await enviar();
  }

  const pasos = () => Array.from(el.querySelectorAll<HTMLLIElement>('ol.pasos li'));
  const alerta = () => el.querySelector('.alert-danger');
  const botonEnviar = () => el.querySelector<HTMLButtonElement>('button[type=submit]')!;

  describe('paso 1: correo', () => {
    it('empieza pidiendo el correo y marca el primer paso como el actual', () => {
      expect(campo('rc-correo')).not.toBeNull();
      expect(campo('rc-codigo')).toBeNull();
      expect(pasos().map((li) => li.getAttribute('aria-current'))).toEqual(['step', null, null]);
      expect(pasos()[0].classList).toContain('activo');
    });

    it('no pide el código si el correo está vacío o mal escrito', async () => {
      await enviar();
      expect(el.textContent).toContain('Este campo es obligatorio.');
      expect(botonEnviar().disabled).toBeTrue();

      await pedirCodigo('camila@correo');
      expect(el.textContent).toContain('Ingresa un correo válido, por ejemplo nombre@dominio.cl.');
      expect(campo('rc-correo')!.classList).toContain('is-invalid');
      expect(auth.solicitarRecuperacion).not.toHaveBeenCalled();
    });

    it('en modo demo muestra el código simulado y pasa al paso 2', async () => {
      await pedirCodigo();

      expect(auth.solicitarRecuperacion).toHaveBeenCalledOnceWith(CORREO);
      expect(el.textContent).toContain('Simulación del correo');
      expect(el.querySelector('.codigo-simulado')?.textContent?.trim()).toBe('482913');
      expect(campo('rc-codigo')).not.toBeNull();
      expect(pasos()[0].classList).toContain('hecho');
      expect(pasos()[0].querySelector('.bi-check-lg')).not.toBeNull();
      expect(pasos()[1].getAttribute('aria-current')).toBe('step');
      expect(alerta()).toBeNull();
    });

    it('si el backend no devuelve el código muestra solo su mensaje', async () => {
      const mensaje = 'Si el correo está registrado, te llegará un código.';
      auth.solicitarRecuperacion.and.resolveTo(exito<SolicitudRecuperacion>(mensaje, { mensaje, codigo: null }));
      await pedirCodigo();

      expect(el.querySelector('.aviso-correo')?.textContent).toContain(mensaje);
      expect(el.querySelector('.codigo-simulado')).toBeNull();
      expect(el.textContent).not.toContain('Simulación del correo');
    });

    it('si la respuesta no trae datos arma el aviso con el mensaje del resultado', async () => {
      auth.solicitarRecuperacion.and.resolveTo(exito('Revisa tu bandeja de entrada.'));
      await pedirCodigo();

      expect(el.querySelector('.aviso-correo')?.textContent).toContain('Revisa tu bandeja de entrada.');
      expect(el.querySelector('.codigo-simulado')).toBeNull();
    });

    it('si el correo no tiene cuenta muestra el error y se queda en el paso 1', async () => {
      auth.solicitarRecuperacion.and.resolveTo(fallo('No hay una cuenta con ese correo.'));
      await pedirCodigo();

      expect(alerta()?.textContent).toContain('No hay una cuenta con ese correo.');
      expect(campo('rc-correo')).not.toBeNull();
      expect(campo('rc-codigo')).toBeNull();
    });

    it('mientras pide el código deshabilita el botón y no envía dos veces', async () => {
      let responder!: (r: Resultado<SolicitudRecuperacion>) => void;
      auth.solicitarRecuperacion.and.returnValue(new Promise<Resultado<SolicitudRecuperacion>>((r) => (responder = r)));
      await pedirCodigo();

      expect(botonEnviar().disabled).toBeTrue();
      expect(botonEnviar().querySelector('.spinner-border')).not.toBeNull();
      await enviar();
      expect(auth.solicitarRecuperacion).toHaveBeenCalledTimes(1);

      responder(exito<SolicitudRecuperacion>(MENSAJE_ENVIO, { mensaje: MENSAJE_ENVIO, codigo: '111222' }));
      await esperar();
      await fixture.whenStable();
      expect(campo('rc-codigo')).not.toBeNull();
    });
  });

  describe('paso 2: código', () => {
    beforeEach(async () => {
      await pedirCodigo();
    });

    it('valida que el código tenga 6 dígitos antes de llamar a la fachada', async () => {
      await verificarCodigo('12ab');

      expect(el.textContent).toContain('El código tiene 6 dígitos.');
      expect(campo('rc-codigo')!.classList).toContain('is-invalid');
      expect(auth.verificarCodigo).not.toHaveBeenCalled();
    });

    it('si el código es incorrecto muestra el error y sigue en el paso 2', async () => {
      auth.verificarCodigo.and.resolveTo(fallo('El código no es correcto. Te quedan 2 intentos.'));
      await verificarCodigo('000000');

      expect(auth.verificarCodigo).toHaveBeenCalledOnceWith('000000');
      expect(alerta()?.textContent).toContain('El código no es correcto. Te quedan 2 intentos.');
      expect(campo('rc-codigo')).not.toBeNull();
      expect(el.querySelector('.codigo-simulado')).not.toBeNull();
    });

    it('si el código venció vuelve al paso 1 con el error y sin el aviso anterior', async () => {
      auth.verificarCodigo.and.resolveTo(fallo('El código venció. Solicita uno nuevo.'));
      await verificarCodigo('482913');

      expect(campo('rc-correo')).not.toBeNull();
      expect(campo('rc-codigo')).toBeNull();
      expect(alerta()?.textContent).toContain('El código venció. Solicita uno nuevo.');
      expect(pasos()[0].getAttribute('aria-current')).toBe('step');

      // Al pedir otro código el campo empieza vacío.
      await pedirCodigo();
      expect(campo('rc-codigo')!.value).toBe('');
    });

    it('con el código correcto avisa y pasa a elegir la nueva contraseña', async () => {
      await verificarCodigo();

      expect(auth.verificarCodigo).toHaveBeenCalledOnceWith('482913');
      expect(notificaciones.exito).toHaveBeenCalledOnceWith('Código verificado. Elige tu nueva contraseña.');
      expect(campo('rc-password')).not.toBeNull();
      expect(pasos()[2].getAttribute('aria-current')).toBe('step');
      expect(alerta()).toBeNull();
    });

    it('Enviar otro código limpia el campo y lo vuelve a pedir al mismo correo', async () => {
      escribir('rc-codigo', '12');
      const reenviar = Array.from(el.querySelectorAll<HTMLButtonElement>('button[type=button]')).find((b) =>
        b.textContent!.includes('Enviar otro código'),
      )!;
      reenviar.click();
      await esperar();
      await fixture.whenStable();

      expect(auth.solicitarRecuperacion).toHaveBeenCalledTimes(2);
      expect(auth.solicitarRecuperacion.calls.mostRecent().args).toEqual([CORREO]);
      expect(campo('rc-codigo')!.value).toBe('');
      expect(el.textContent).not.toContain('El código tiene 6 dígitos.');
    });

    it('mientras verifica deshabilita los dos botones', async () => {
      let responder!: (r: Resultado) => void;
      auth.verificarCodigo.and.returnValue(new Promise<Resultado>((r) => (responder = r)));
      await verificarCodigo();

      const botones = Array.from(el.querySelectorAll<HTMLButtonElement>('form button'));
      expect(botones.every((b) => b.disabled)).toBeTrue();
      await enviar();
      expect(auth.verificarCodigo).toHaveBeenCalledTimes(1);

      responder(exito('Código verificado.'));
      await esperar();
      await fixture.whenStable();
      expect(campo('rc-password')).not.toBeNull();
    });
  });

  describe('paso 3: nueva contraseña', () => {
    beforeEach(async () => {
      await pedirCodigo();
      await verificarCodigo();
    });

    it('valida las reglas de la contraseña y la confirmación', async () => {
      await nuevaPassword('abc');
      expect(el.textContent).toContain('La contraseña debe cumplir: entre 8 y 20 caracteres.');

      await nuevaPassword('Nueva#2026', 'Nueva#2027');
      expect(el.textContent).toContain('Las contraseñas no coinciden.');
      expect(auth.restablecerPassword).not.toHaveBeenCalled();
    });

    it('guarda la nueva contraseña, avisa y lleva a iniciar sesión', async () => {
      await nuevaPassword('Nueva#2026');

      expect(auth.restablecerPassword).toHaveBeenCalledOnceWith('Nueva#2026');
      expect(notificaciones.exito).toHaveBeenCalledWith('Tu contraseña se actualizó. Ya puedes iniciar sesión.');
      expect(router.navigate).toHaveBeenCalledOnceWith(['/iniciar-sesion']);
    });

    it('si el backend rechaza la contraseña muestra el error y sigue en el paso 3', async () => {
      auth.restablecerPassword.and.resolveTo(fallo('La contraseña no puede contener tu nombre de usuario.'));
      await nuevaPassword('Camila#2026');

      expect(alerta()?.textContent).toContain('La contraseña no puede contener tu nombre de usuario.');
      expect(campo('rc-password')).not.toBeNull();
      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('si la recuperación venció vuelve al paso 1 y limpia los formularios', async () => {
      auth.restablecerPassword.and.resolveTo(fallo('La recuperación venció. Solicita un código nuevo.'));
      await nuevaPassword('Nueva#2026');

      expect(campo('rc-correo')).not.toBeNull();
      expect(campo('rc-password')).toBeNull();
      expect(alerta()?.textContent).toContain('La recuperación venció. Solicita un código nuevo.');
      expect(router.navigate).not.toHaveBeenCalled();

      await pedirCodigo();
      expect(campo('rc-codigo')!.value).toBe('');
    });

    it('mientras guarda deshabilita el botón y no envía dos veces', async () => {
      let responder!: (r: Resultado) => void;
      auth.restablecerPassword.and.returnValue(new Promise<Resultado>((r) => (responder = r)));
      await nuevaPassword('Nueva#2026');

      expect(botonEnviar().disabled).toBeTrue();
      expect(botonEnviar().getAttribute('aria-busy')).toBe('true');
      await enviar();
      expect(auth.restablecerPassword).toHaveBeenCalledTimes(1);

      responder(exito('Listo.'));
      await esperar();
      await fixture.whenStable();
      expect(router.navigate).toHaveBeenCalledOnceWith(['/iniciar-sesion']);
    });
  });
});
