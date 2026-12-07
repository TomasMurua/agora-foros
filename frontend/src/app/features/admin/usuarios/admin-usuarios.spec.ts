import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdminFacade, UsuarioAdmin } from '../../../core/facades/admin.facade';
import { Resultado, exito, fallo } from '../../../core/models/resultado.model';
import { aUsuario } from '../../../core/repositories/usuario.repository';
import { ConfirmacionService } from '../../../core/services/confirmacion.service';
import { NotificacionService } from '../../../core/services/notificacion.service';
import { USUARIOS_DTO } from '../../../../testing/datos-prueba';
import { esperar } from '../../../../testing/http-prueba';
import { AdminUsuarios } from './admin-usuarios';

describe('AdminUsuarios', () => {
  let fixture: ComponentFixture<AdminUsuarios>;
  let elemento: HTMLElement;
  let usuarios: WritableSignal<UsuarioAdmin[]>;
  let admin: {
    usuarios: WritableSignal<UsuarioAdmin[]>;
    cargarUsuarios: jasmine.Spy;
    esUsuarioActual: jasmine.Spy;
    cambiarRol: jasmine.Spy;
    alternarBloqueo: jasmine.Spy;
    eliminarUsuario: jasmine.Spy;
  };
  let notificaciones: NotificacionService;
  let confirmar: jasmine.Spy;

  /** Temas publicados por cuenta: admin 0, moderador 1, camila 3, matías 2, fernanda 0. */
  const TEMAS: Record<number, number> = { 1: 0, 2: 1, 3: 3, 4: 2, 5: 0 };

  beforeEach(() => {
    usuarios = signal(USUARIOS_DTO().map((dto) => ({ ...aUsuario(dto), temas: TEMAS[dto.id] })));
    admin = {
      usuarios,
      cargarUsuarios: jasmine.createSpy('cargarUsuarios').and.resolveTo(exito('Cuentas actualizadas.')),
      // La sesión de prueba es la del administrador (id 1).
      esUsuarioActual: jasmine.createSpy('esUsuarioActual').and.callFake((id: number) => id === 1),
      cambiarRol: jasmine.createSpy('cambiarRol').and.resolveTo(exito('camila.diaz ahora tiene el rol MODERADOR.')),
      alternarBloqueo: jasmine.createSpy('alternarBloqueo').and.resolveTo(exito('La cuenta de camila.diaz quedó bloqueada.')),
      eliminarUsuario: jasmine.createSpy('eliminarUsuario').and.resolveTo(exito('La cuenta de camila.diaz fue eliminada.')),
    };
    TestBed.configureTestingModule({ providers: [{ provide: AdminFacade, useValue: admin }] });
    notificaciones = TestBed.inject(NotificacionService);
    confirmar = spyOn(TestBed.inject(ConfirmacionService), 'confirmar').and.resolveTo(true);
  });

  async function crear(): Promise<void> {
    fixture = TestBed.createComponent(AdminUsuarios);
    elemento = fixture.nativeElement;
    fixture.detectChanges();
    await estabilizar();
  }

  // ---- Ayudantes ----

  const filas = () => Array.from(elemento.querySelectorAll<HTMLElement>('.lista-filas .fila:not(.fila-cabecera)'));
  const nombres = () => filas().map((f) => f.querySelector('.texto-suave.d-block')!.textContent!.trim().split(' ')[0]);
  const fila = (usuario: string) => filas().find((f) => f.textContent?.includes(`@${usuario} `))!;
  const selectRol = (id: number) => elemento.querySelector<HTMLSelectElement>(`#rol-${id}`)!;
  const botonBloqueo = (usuario: string) => fila(usuario).querySelector<HTMLButtonElement>('.col-lg-3 button:first-child')!;
  const botonEliminar = (usuario: string) =>
    fila(usuario).querySelector<HTMLButtonElement>(`[aria-label="Eliminar la cuenta de ${usuario}"]`)!;
  const contador = () => elemento.querySelector('p.small.texto-suave')?.textContent?.trim();
  const ultimoAviso = () => notificaciones.avisos().at(-1);

  async function estabilizar(): Promise<void> {
    await esperar();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function clic(b: HTMLElement): Promise<void> {
    b.click();
    await estabilizar();
  }

  async function buscar(texto: string): Promise<void> {
    const campo = elemento.querySelector<HTMLInputElement>('#au-texto')!;
    campo.value = texto;
    campo.dispatchEvent(new Event('input'));
    await estabilizar();
  }

  async function elegir(select: HTMLSelectElement, valor: string): Promise<void> {
    select.value = valor;
    select.dispatchEvent(new Event('change'));
    await estabilizar();
  }

  function pendiente(espia: jasmine.Spy): (r: Resultado) => void {
    let resolver!: (r: Resultado) => void;
    espia.and.returnValue(new Promise<Resultado>((r) => (resolver = r)));
    return (r) => resolver(r);
  }

  // ---- Pruebas ----

  describe('carga', () => {
    it('muestra un spinner mientras pide las cuentas', async () => {
      const resolver = pendiente(admin.cargarUsuarios);
      await crear();

      expect(elemento.querySelector('[role="status"]')?.textContent).toContain('Cargando las cuentas...');
      expect(filas().length).toBe(0);

      resolver(exito('Cuentas actualizadas.'));
      await estabilizar();

      expect(elemento.querySelector('[role="status"]')).toBeNull();
      expect(filas().length).toBe(5);
    });

    it('muestra el error con un botón para reintentar y avisa del problema', async () => {
      admin.cargarUsuarios.and.resolveTo(fallo('Solo un administrador puede hacer esto.'));
      await crear();

      expect(elemento.querySelector('app-estado-vacio h3')?.textContent).toBe('No se pudieron cargar las cuentas');
      expect(elemento.querySelector('app-estado-vacio')?.textContent).toContain('Solo un administrador puede hacer esto.');
      expect(ultimoAviso()).toEqual(jasmine.objectContaining({ tipo: 'error', mensaje: 'Solo un administrador puede hacer esto.' }));

      admin.cargarUsuarios.and.resolveTo(exito('Cuentas actualizadas.'));
      const reintentar = Array.from(elemento.querySelectorAll<HTMLButtonElement>('app-estado-vacio button')).find((b) =>
        b.textContent?.includes('Reintentar'),
      )!;
      await clic(reintentar);

      expect(admin.cargarUsuarios).toHaveBeenCalledTimes(2);
      expect(filas().length).toBe(5);
    });
  });

  describe('lista', () => {
    beforeEach(crear);

    it('muestra todas las cuentas con su rol, estado y temas publicados', () => {
      expect(contador()).toBe('5 de 5 cuentas');
      expect(nombres()).toEqual(['@admin', '@moderador', '@camila.diaz', '@matias.soto', '@fernanda.lagos']);

      const camila = fila('camila.diaz');
      expect(camila.querySelector('strong')!.textContent).toContain('Camila Díaz');
      expect(camila.textContent).toContain('camila.diaz@agoraforos.cl');
      expect(camila.textContent).toContain('3 temas');
      expect(camila.textContent).toContain('Activa');
      expect(selectRol(3).value).toBe('USUARIO');
      expect(Array.from(selectRol(3).options).map((o) => o.textContent!.trim())).toEqual(['Administrador', 'Moderador', 'Usuario']);
      expect(botonBloqueo('camila.diaz').textContent).toContain('Bloquear');
      expect(botonBloqueo('camila.diaz').classList).toContain('btn-outline-warning');

      expect(fila('moderador').textContent).toContain('1 tema');
      expect(fila('moderador').textContent).not.toContain('1 temas');
      expect(selectRol(2).value).toBe('MODERADOR');
    });

    it('marca las cuentas bloqueadas y ofrece desbloquearlas', () => {
      const fernanda = fila('fernanda.lagos');

      expect(fernanda.classList).toContain('fila-baneada');
      expect(fernanda.querySelector('.text-bg-danger')!.textContent).toBe('Bloqueada');
      expect(botonBloqueo('fernanda.lagos').textContent).toContain('Desbloquear');
      expect(botonBloqueo('fernanda.lagos').classList).toContain('btn-outline-success');
    });

    it('marca la cuenta propia y no deja cambiarla', () => {
      const propia = fila('admin');

      expect(propia.querySelector('strong')!.textContent).toContain('Tú');
      expect(selectRol(1).disabled).toBeTrue();
      expect(botonBloqueo('admin').disabled).toBeTrue();
      expect(botonEliminar('admin').disabled).toBeTrue();

      expect(fila('camila.diaz').querySelector('strong')!.textContent).not.toContain('Tú');
      expect(selectRol(3).disabled).toBeFalse();
    });
  });

  describe('filtros', () => {
    beforeEach(crear);

    it('busca por nombre sin importar tildes ni mayúsculas', async () => {
      await buscar('DIAZ');

      expect(nombres()).toEqual(['@camila.diaz']);
      expect(contador()).toBe('1 de 5 cuentas');
    });

    it('busca también por correo y nombre de usuario', async () => {
      await buscar('matias.soto@');
      expect(nombres()).toEqual(['@matias.soto']);

      await buscar('lagos');
      expect(nombres()).toEqual(['@fernanda.lagos']);
    });

    it('filtra por rol', async () => {
      await elegir(elemento.querySelector<HTMLSelectElement>('#au-rol')!, 'MODERADOR');

      expect(nombres()).toEqual(['@moderador']);
    });

    it('filtra por cuentas activas o bloqueadas', async () => {
      const estado = elemento.querySelector<HTMLSelectElement>('#au-estado')!;

      await elegir(estado, 'bloqueados');
      expect(nombres()).toEqual(['@fernanda.lagos']);

      await elegir(estado, 'activos');
      expect(nombres()).toEqual(['@admin', '@moderador', '@camila.diaz', '@matias.soto']);
    });

    it('combina los filtros y muestra el estado vacío si nada coincide', async () => {
      await elegir(elemento.querySelector<HTMLSelectElement>('#au-rol')!, 'ADMIN');
      await buscar('camila');

      expect(filas().length).toBe(0);
      expect(contador()).toBe('0 de 5 cuentas');
      expect(elemento.querySelector('app-estado-vacio h3')?.textContent).toBe('Ninguna cuenta coincide');
    });

    it('el botón de limpiar quita todos los filtros', async () => {
      await elegir(elemento.querySelector<HTMLSelectElement>('#au-estado')!, 'bloqueados');
      await buscar('fernanda');
      expect(filas().length).toBe(1);

      await clic(elemento.querySelector<HTMLButtonElement>('button[title="Limpiar filtros"]')!);

      expect(filas().length).toBe(5);
      expect(elemento.querySelector<HTMLInputElement>('#au-texto')!.value).toBe('');
      expect(elemento.querySelector<HTMLSelectElement>('#au-estado')!.value).toBe('');
    });

    it('avisa si la búsqueda supera los 60 caracteres', async () => {
      await buscar('a'.repeat(61));

      expect(elemento.querySelector('#au-texto')!.classList).toContain('is-invalid');
      expect(elemento.querySelector('form .invalid-feedback')!.textContent!.trim()).toBe('No puede superar los 60 caracteres.');
    });
  });

  describe('cambiar rol', () => {
    beforeEach(crear);

    it('pide confirmación con los roles de antes y después, y cambia el rol', async () => {
      await elegir(selectRol(3), 'MODERADOR');

      expect(confirmar).toHaveBeenCalledOnceWith({
        titulo: 'Cambiar rol',
        mensaje: 'camila.diaz pasará de Usuario a Moderador. Sus permisos cambian de inmediato.',
        textoConfirmar: 'Cambiar rol',
      });
      expect(admin.cambiarRol).toHaveBeenCalledOnceWith(3, 'MODERADOR');
      expect(ultimoAviso()).toEqual(jasmine.objectContaining({ tipo: 'exito', mensaje: 'camila.diaz ahora tiene el rol MODERADOR.' }));
      expect(selectRol(3).value).toBe('MODERADOR');
    });

    it('vuelve el select al rol actual si se cancela', async () => {
      confirmar.and.resolveTo(false);

      await elegir(selectRol(3), 'ADMIN');

      expect(admin.cambiarRol).not.toHaveBeenCalled();
      expect(selectRol(3).value).toBe('USUARIO');
    });

    it('vuelve el select al rol actual y muestra el error si el backend no lo cambia', async () => {
      admin.cambiarRol.and.resolveTo(fallo('La cuenta no existe.'));

      await elegir(selectRol(4), 'MODERADOR');

      expect(ultimoAviso()).toEqual(jasmine.objectContaining({ tipo: 'error', mensaje: 'La cuenta no existe.' }));
      expect(selectRol(4).value).toBe('USUARIO');
    });
  });

  describe('bloquear y desbloquear', () => {
    beforeEach(crear);

    it('pide confirmación de peligro antes de bloquear una cuenta activa', async () => {
      await clic(botonBloqueo('camila.diaz'));

      expect(confirmar).toHaveBeenCalledOnceWith({
        titulo: 'Bloquear cuenta',
        mensaje: 'camila.diaz no podrá iniciar sesión mientras su cuenta esté bloqueada. Si tiene una sesión abierta, se cerrará.',
        textoConfirmar: 'Bloquear',
        peligro: true,
      });
      expect(admin.alternarBloqueo).toHaveBeenCalledOnceWith(3);
      expect(ultimoAviso()).toEqual(jasmine.objectContaining({ tipo: 'exito', mensaje: 'La cuenta de camila.diaz quedó bloqueada.' }));
    });

    it('desbloquea una cuenta bloqueada sin marcarlo como peligro', async () => {
      admin.alternarBloqueo.and.resolveTo(exito('La cuenta de fernanda.lagos volvió a estar activa.'));

      await clic(botonBloqueo('fernanda.lagos'));

      expect(confirmar).toHaveBeenCalledOnceWith({
        titulo: 'Desbloquear cuenta',
        mensaje: 'fernanda.lagos podrá volver a iniciar sesión.',
        textoConfirmar: 'Desbloquear',
        peligro: false,
      });
      expect(admin.alternarBloqueo).toHaveBeenCalledOnceWith(5);
    });

    it('no hace nada si se cancela la confirmación', async () => {
      confirmar.and.resolveTo(false);

      await clic(botonBloqueo('matias.soto'));

      expect(admin.alternarBloqueo).not.toHaveBeenCalled();
      expect(notificaciones.avisos()).toEqual([]);
    });
  });

  describe('eliminar cuenta', () => {
    beforeEach(crear);

    it('avisa que los temas quedan publicados y elimina la cuenta', async () => {
      await clic(botonEliminar('camila.diaz'));

      expect(confirmar).toHaveBeenCalledOnceWith({
        titulo: 'Eliminar cuenta',
        mensaje: 'Vas a eliminar la cuenta de camila.diaz. Sus 3 temas quedarán publicados. Esta acción no se puede deshacer.',
        textoConfirmar: 'Eliminar cuenta',
        peligro: true,
      });
      expect(admin.eliminarUsuario).toHaveBeenCalledOnceWith(3);
      expect(ultimoAviso()).toEqual(jasmine.objectContaining({ tipo: 'exito', mensaje: 'La cuenta de camila.diaz fue eliminada.' }));
    });

    it('usa el singular si la cuenta tiene un solo tema', async () => {
      await clic(botonEliminar('moderador'));

      expect(confirmar.calls.mostRecent().args[0].mensaje).toBe(
        'Vas a eliminar la cuenta de moderador. Su tema quedará publicado. Esta acción no se puede deshacer.',
      );
    });

    it('lo dice si la cuenta no tiene temas', async () => {
      await clic(botonEliminar('fernanda.lagos'));

      expect(confirmar.calls.mostRecent().args[0].mensaje).toBe(
        'Vas a eliminar la cuenta de fernanda.lagos. No tiene temas publicados. Esta acción no se puede deshacer.',
      );
    });

    it('no elimina si se cancela la confirmación', async () => {
      confirmar.and.resolveTo(false);

      await clic(botonEliminar('matias.soto'));

      expect(admin.eliminarUsuario).not.toHaveBeenCalled();
    });

    it('muestra el error del backend si no se pudo eliminar', async () => {
      admin.eliminarUsuario.and.resolveTo(fallo('No se pudo conectar con el servidor.'));

      await clic(botonEliminar('matias.soto'));

      expect(ultimoAviso()).toEqual(jasmine.objectContaining({ tipo: 'error', mensaje: 'No se pudo conectar con el servidor.' }));
    });
  });

  describe('mientras procesa', () => {
    beforeEach(crear);

    it('deshabilita los selects y botones de todas las cuentas hasta que termina', async () => {
      const resolver = pendiente(admin.alternarBloqueo);
      await clic(botonBloqueo('camila.diaz'));

      expect(selectRol(4).disabled).toBeTrue();
      expect(botonBloqueo('matias.soto').disabled).toBeTrue();
      expect(botonEliminar('fernanda.lagos').disabled).toBeTrue();

      resolver(exito('La cuenta de camila.diaz quedó bloqueada.'));
      await estabilizar();

      expect(selectRol(4).disabled).toBeFalse();
      expect(botonBloqueo('matias.soto').disabled).toBeFalse();
    });

    it('ignora otra acción mientras la anterior sigue en curso', async () => {
      const resolver = pendiente(admin.alternarBloqueo);
      await clic(botonBloqueo('camila.diaz'));

      await fixture.componentInstance['eliminar'](usuarios()[3]);

      expect(admin.eliminarUsuario).not.toHaveBeenCalled();
      resolver(exito('La cuenta de camila.diaz quedó bloqueada.'));
      await estabilizar();
    });
  });
});
