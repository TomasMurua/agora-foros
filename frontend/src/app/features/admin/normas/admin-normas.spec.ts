import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdminFacade } from '../../../core/facades/admin.facade';
import { ModeracionFacade } from '../../../core/facades/moderacion.facade';
import { Norma } from '../../../core/models/moderacion.model';
import { Resultado, exito, fallo } from '../../../core/models/resultado.model';
import { ConfirmacionService } from '../../../core/services/confirmacion.service';
import { NotificacionService } from '../../../core/services/notificacion.service';
import { NORMAS_DTO } from '../../../../testing/datos-prueba';
import { esperar } from '../../../../testing/http-prueba';
import { AdminNormas } from './admin-normas';

describe('AdminNormas', () => {
  let fixture: ComponentFixture<AdminNormas>;
  let elemento: HTMLElement;
  let normas: WritableSignal<Norma[]>;
  let admin: {
    existeNorma: jasmine.Spy;
    usosDeNorma: jasmine.Spy;
    crearNorma: jasmine.Spy;
    editarNorma: jasmine.Spy;
    alternarNorma: jasmine.Spy;
    eliminarNorma: jasmine.Spy;
  };
  let notificaciones: NotificacionService;
  let confirmar: jasmine.Spy;
  /** Veces que cada norma aparece en reportes o sanciones: N1 sin usos, N2 citada una vez, N3 citada tres veces. */
  let usos: Record<number, number>;

  const DESCRIPCION_VALIDA = 'No repitas el mismo mensaje en varios temas.';

  beforeEach(async () => {
    usos = { 2: 1, 3: 3 };
    normas = signal(NORMAS_DTO());
    admin = {
      existeNorma: jasmine
        .createSpy('existeNorma')
        .and.callFake((titulo: string, excluirId: number | null = null) =>
          normas().some((n) => n.titulo.toLowerCase() === titulo.trim().toLowerCase() && n.id !== excluirId),
        ),
      usosDeNorma: jasmine.createSpy('usosDeNorma').and.callFake((id: number) => usos[id] ?? 0),
      crearNorma: jasmine.createSpy('crearNorma').and.resolveTo(exito('La norma N4 quedó creada.')),
      editarNorma: jasmine.createSpy('editarNorma').and.resolveTo(exito('La norma N1 quedó actualizada.')),
      alternarNorma: jasmine.createSpy('alternarNorma').and.resolveTo(exito('La norma N2 quedó desactivada.')),
      eliminarNorma: jasmine.createSpy('eliminarNorma').and.resolveTo(exito('La norma N1 fue eliminada.')),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AdminFacade, useValue: admin },
        { provide: ModeracionFacade, useValue: { normas } },
      ],
    });
    notificaciones = TestBed.inject(NotificacionService);
    confirmar = spyOn(TestBed.inject(ConfirmacionService), 'confirmar').and.resolveTo(true);
    fixture = TestBed.createComponent(AdminNormas);
    elemento = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  // ---- Ayudantes ----

  const campoTitulo = () => elemento.querySelector<HTMLInputElement>('#an-titulo')!;
  const campoDescripcion = () => elemento.querySelector<HTMLTextAreaElement>('#an-descripcion')!;
  const radio = (gravedad: string) => elemento.querySelector<HTMLInputElement>(`#gravedad-${gravedad}`)!;
  const botonEnviar = () => elemento.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const tituloFormulario = () => elemento.querySelector('#titulo-form-norma')!.textContent!.trim();
  const errores = () => Array.from(elemento.querySelectorAll('form .invalid-feedback')).map((e) => e.textContent!.trim());
  const filas = () => Array.from(elemento.querySelectorAll<HTMLElement>('.lista-filas .fila'));
  const fila = (codigo: string) => filas().find((f) => f.querySelector('.codigo-norma')?.textContent?.trim() === codigo)!;
  const boton = (codigo: string, texto: string) =>
    Array.from(fila(codigo).querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.includes(texto))!;
  const botonEliminar = (codigo: string) => fila(codigo).querySelector<HTMLButtonElement>('button:last-child')!;
  const ultimoAviso = () => notificaciones.avisos().at(-1);

  function escribir(campo: HTMLInputElement | HTMLTextAreaElement, valor: string): void {
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
    campo.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
  }

  async function estabilizar(): Promise<void> {
    await esperar();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function enviar(): Promise<void> {
    elemento.querySelector('form')!.dispatchEvent(new Event('submit'));
    await estabilizar();
  }

  async function clic(b: HTMLElement): Promise<void> {
    b.click();
    await estabilizar();
  }

  function pendiente(espia: jasmine.Spy): (r: Resultado) => void {
    let resolver!: (r: Resultado) => void;
    espia.and.returnValue(new Promise<Resultado>((r) => (resolver = r)));
    return (r) => resolver(r);
  }

  // ---- Pruebas ----

  describe('lista de normas', () => {
    it('muestra código, título, gravedad, descripción y cuántas veces se cita cada norma', () => {
      expect(filas().length).toBe(3);

      const n1 = fila('N1');
      expect(n1.querySelector('strong')!.textContent).toBe('Respeto');
      expect(n1.querySelector('.gravedad')!.classList).toContain('gravedad-alta');
      expect(n1.querySelector('.gravedad')!.textContent!.trim()).toBe('Gravedad alta');
      expect(n1.textContent).toContain('Sin insultos ni ataques personales.');
      expect(n1.textContent).toContain('Citada en 0 reportes o sanciones');

      expect(fila('N2').textContent).toContain('Citada en 1 reporte o sanción');
      expect(fila('N3').textContent).toContain('Citada en 3 reportes o sanciones');
    });

    it('marca las normas inactivas y ofrece activarlas', () => {
      expect(fila('N3').textContent).toContain('Inactiva');
      expect(fila('N3').querySelector('.bi-toggle-off')).not.toBeNull();
      expect(boton('N3', 'Activar').title).toBe('Vuelve a poder citarse en reportes y baneos');

      expect(fila('N1').textContent).not.toContain('Inactiva');
      expect(fila('N1').querySelector('.bi-toggle-on')).not.toBeNull();
      expect(boton('N1', 'Desactivar').title).toBe('Deja de poder citarse en reportes y baneos nuevos');
    });

    it('distingue el botón de eliminar de una norma citada', () => {
      expect(botonEliminar('N1').getAttribute('aria-label')).toBe('Eliminar N1');
      expect(botonEliminar('N1').classList).toContain('btn-outline-danger');

      expect(botonEliminar('N2').getAttribute('aria-label')).toBe('N2 está citada y no se puede eliminar. Desactívala en su lugar.');
      expect(botonEliminar('N2').classList).toContain('btn-outline-secondary');
    });
  });

  describe('formulario', () => {
    it('empieza en modo "Nueva norma" con gravedad media marcada', () => {
      expect(tituloFormulario()).toBe('Nueva norma');
      expect(botonEnviar().textContent).toContain('Crear norma');
      expect(radio('MEDIA').checked).toBeTrue();
      expect(Array.from(elemento.querySelectorAll('fieldset label')).map((l) => l.textContent!.trim())).toEqual(['Baja', 'Media', 'Alta']);
    });

    it('muestra los errores de campos obligatorios y no llama a la fachada si se envía vacío', async () => {
      await enviar();

      expect(errores()).toEqual(['Este campo es obligatorio.', 'Este campo es obligatorio.']);
      expect(campoTitulo().classList).toContain('is-invalid');
      expect(campoDescripcion().classList).toContain('is-invalid');
      expect(botonEnviar().disabled).toBeTrue();
      expect(admin.crearNorma).not.toHaveBeenCalled();
    });

    it('valida los largos mínimos del título y la descripción', () => {
      escribir(campoTitulo(), 'Spam');
      escribir(campoDescripcion(), 'Muy corta');

      expect(errores()).toEqual(['Debe tener al menos 5 caracteres.', 'Debe tener al menos 10 caracteres.']);
    });

    it('rechaza una descripción formada solo por espacios', () => {
      escribir(campoDescripcion(), ' '.repeat(12));

      expect(errores()).toEqual(['El texto no puede tener solo espacios.']);
    });

    it('avisa que ya existe una norma con ese título', async () => {
      escribir(campoTitulo(), 'sin spam');
      escribir(campoDescripcion(), DESCRIPCION_VALIDA);
      await enviar();

      expect(errores()).toEqual(['Ya existe una norma con ese título.']);
      expect(admin.crearNorma).not.toHaveBeenCalled();
    });

    it('crea la norma con la gravedad elegida, avisa el éxito y limpia el formulario', async () => {
      escribir(campoTitulo(), 'Sin mensajes duplicados');
      escribir(campoDescripcion(), DESCRIPCION_VALIDA);
      radio('ALTA').click();
      fixture.detectChanges();
      await enviar();

      expect(admin.crearNorma).toHaveBeenCalledOnceWith({
        titulo: 'Sin mensajes duplicados',
        descripcion: DESCRIPCION_VALIDA,
        gravedad: 'ALTA',
      });
      expect(ultimoAviso()).toEqual(jasmine.objectContaining({ tipo: 'exito', mensaje: 'La norma N4 quedó creada.' }));
      expect(campoTitulo().value).toBe('');
      expect(campoDescripcion().value).toBe('');
      expect(radio('MEDIA').checked).toBeTrue();
    });

    it('muestra el error del backend y conserva lo escrito si no se pudo crear', async () => {
      admin.crearNorma.and.resolveTo(fallo('Solo un administrador puede hacer esto.'));
      escribir(campoTitulo(), 'Sin mensajes duplicados');
      escribir(campoDescripcion(), DESCRIPCION_VALIDA);
      await enviar();

      expect(ultimoAviso()).toEqual(jasmine.objectContaining({ tipo: 'error', mensaje: 'Solo un administrador puede hacer esto.' }));
      expect(campoTitulo().value).toBe('Sin mensajes duplicados');
    });

    it('deshabilita los botones y muestra un spinner mientras guarda', async () => {
      const resolver = pendiente(admin.crearNorma);
      escribir(campoTitulo(), 'Sin mensajes duplicados');
      escribir(campoDescripcion(), DESCRIPCION_VALIDA);
      await enviar();

      expect(botonEnviar().disabled).toBeTrue();
      expect(botonEnviar().querySelector('.spinner-border')).not.toBeNull();
      expect(filas().every((f) => Array.from(f.querySelectorAll('button')).every((b) => b.disabled))).toBeTrue();

      resolver(exito('La norma N4 quedó creada.'));
      await estabilizar();

      expect(botonEnviar().disabled).toBeFalse();
      expect(boton('N1', 'Editar').disabled).toBeFalse();
    });

    it('ignora otra acción mientras la anterior sigue en curso', async () => {
      const resolver = pendiente(admin.crearNorma);
      escribir(campoTitulo(), 'Sin mensajes duplicados');
      escribir(campoDescripcion(), DESCRIPCION_VALIDA);
      await enviar();

      await fixture.componentInstance['alternar'](normas()[0]);

      expect(admin.alternarNorma).not.toHaveBeenCalled();
      resolver(exito('La norma N4 quedó creada.'));
      await estabilizar();
    });
  });

  describe('edición', () => {
    it('carga la norma en el formulario, con su gravedad, y marca su fila', async () => {
      await clic(boton('N1', 'Editar'));

      expect(tituloFormulario()).toBe('Editar norma');
      expect(campoTitulo().value).toBe('Respeto');
      expect(campoDescripcion().value).toBe('Sin insultos ni ataques personales.');
      expect(radio('ALTA').checked).toBeTrue();
      expect(botonEnviar().textContent).toContain('Guardar cambios');
      expect(fila('N1').classList).toContain('fila-activa');
    });

    it('guarda los cambios con el id de la norma y vuelve al modo de creación', async () => {
      await clic(boton('N1', 'Editar'));
      radio('MEDIA').click();
      escribir(campoDescripcion(), 'Sin insultos, burlas ni ataques personales.');
      await enviar();

      expect(admin.existeNorma).toHaveBeenCalledWith('Respeto', 1);
      expect(admin.editarNorma).toHaveBeenCalledOnceWith(1, {
        titulo: 'Respeto',
        descripcion: 'Sin insultos, burlas ni ataques personales.',
        gravedad: 'MEDIA',
      });
      expect(admin.crearNorma).not.toHaveBeenCalled();
      expect(tituloFormulario()).toBe('Nueva norma');
    });

    it('cancelar descarta la edición', async () => {
      await clic(boton('N1', 'Editar'));
      const cancelar = Array.from(elemento.querySelectorAll<HTMLButtonElement>('form button')).find((b) =>
        b.textContent?.includes('Cancelar'),
      )!;
      await clic(cancelar);

      expect(tituloFormulario()).toBe('Nueva norma');
      expect(campoTitulo().value).toBe('');
      expect(elemento.querySelector('.fila-activa')).toBeNull();
    });
  });

  describe('activar y desactivar', () => {
    it('desactiva una norma activa y muestra el mensaje de la fachada', async () => {
      await clic(boton('N2', 'Desactivar'));

      expect(admin.alternarNorma).toHaveBeenCalledOnceWith(2);
      expect(ultimoAviso()).toEqual(jasmine.objectContaining({ tipo: 'exito', mensaje: 'La norma N2 quedó desactivada.' }));
    });

    it('activa una norma inactiva', async () => {
      admin.alternarNorma.and.resolveTo(exito('La norma N3 volvió a estar activa.'));

      await clic(boton('N3', 'Activar'));

      expect(admin.alternarNorma).toHaveBeenCalledOnceWith(3);
      expect(ultimoAviso()?.mensaje).toBe('La norma N3 volvió a estar activa.');
    });

    it('muestra el error si no se pudo cambiar el estado', async () => {
      admin.alternarNorma.and.resolveTo(fallo('La norma no existe.'));

      await clic(boton('N1', 'Desactivar'));

      expect(ultimoAviso()).toEqual(jasmine.objectContaining({ tipo: 'error', mensaje: 'La norma no existe.' }));
    });
  });

  describe('eliminación', () => {
    it('pide confirmación y elimina una norma que nadie cita', async () => {
      await clic(botonEliminar('N1'));

      expect(confirmar).toHaveBeenCalledOnceWith({
        titulo: 'Eliminar norma',
        mensaje: 'Vas a eliminar N1 "Respeto". Esta acción no se puede deshacer.',
        textoConfirmar: 'Eliminar',
        peligro: true,
      });
      expect(admin.eliminarNorma).toHaveBeenCalledOnceWith(1);
      expect(ultimoAviso()?.tipo).toBe('exito');
    });

    it('no elimina si se cancela la confirmación', async () => {
      confirmar.and.resolveTo(false);

      await clic(botonEliminar('N1'));

      expect(admin.eliminarNorma).not.toHaveBeenCalled();
      expect(notificaciones.avisos()).toEqual([]);
    });

    it('limpia el formulario si se elimina la norma que se estaba editando', async () => {
      await clic(boton('N1', 'Editar'));
      await clic(botonEliminar('N1'));

      expect(tituloFormulario()).toBe('Nueva norma');
    });

    it('sigue editando si se elimina otra norma', async () => {
      usos = {};
      fixture.detectChanges();
      await clic(boton('N2', 'Editar'));
      await clic(botonEliminar('N1'));

      expect(admin.eliminarNorma).toHaveBeenCalledOnceWith(1);
      expect(tituloFormulario()).toBe('Editar norma');
      expect(campoTitulo().value).toBe('Sin spam');
    });

    it('mantiene la edición si el backend no elimina', async () => {
      admin.eliminarNorma.and.resolveTo(fallo('La norma no existe.'));
      await clic(boton('N1', 'Editar'));
      await clic(botonEliminar('N1'));

      expect(ultimoAviso()?.tipo).toBe('error');
      expect(tituloFormulario()).toBe('Editar norma');
    });

    it('ofrece desactivar una norma activa citada una vez en vez de eliminarla', async () => {
      await clic(botonEliminar('N2'));

      expect(confirmar).toHaveBeenCalledOnceWith({
        titulo: 'No se puede eliminar',
        mensaje:
          'N2 aparece en un reporte o sanción, así que se conserva para el historial. Puedes desactivarla: seguirá en los registros, pero nadie podrá citarla en reportes ni baneos nuevos.',
        textoConfirmar: 'Desactivar norma',
      });
      expect(admin.eliminarNorma).not.toHaveBeenCalled();
      expect(admin.alternarNorma).toHaveBeenCalledOnceWith(2);
    });

    it('usa el plural cuando la norma activa citada tiene varios usos', async () => {
      usos = { 1: 4 };
      fixture.detectChanges();

      await clic(botonEliminar('N1'));

      expect(confirmar.calls.mostRecent().args[0].mensaje).toContain('N1 aparece en 4 reportes o sanciones');
    });

    it('no desactiva la norma citada si se rechaza la sugerencia', async () => {
      confirmar.and.resolveTo(false);

      await clic(botonEliminar('N2'));

      expect(admin.alternarNorma).not.toHaveBeenCalled();
      expect(admin.eliminarNorma).not.toHaveBeenCalled();
    });

    it('solo informa si la norma citada ya estaba desactivada', async () => {
      await clic(botonEliminar('N3'));

      expect(confirmar).not.toHaveBeenCalled();
      expect(admin.alternarNorma).not.toHaveBeenCalled();
      expect(admin.eliminarNorma).not.toHaveBeenCalled();
      expect(ultimoAviso()).toEqual(
        jasmine.objectContaining({
          tipo: 'info',
          mensaje: 'N3 ya está desactivada. Se conserva porque la citan 3 reportes o sanciones.',
        }),
      );
    });
  });
});
