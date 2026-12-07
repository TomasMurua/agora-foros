import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdminFacade, iconoDeCategoria } from '../../../core/facades/admin.facade';
import { ForoFacade } from '../../../core/facades/foro.facade';
import { Categoria } from '../../../core/models/foro.model';
import { Resultado, exito, fallo } from '../../../core/models/resultado.model';
import { ConfirmacionService } from '../../../core/services/confirmacion.service';
import { NotificacionService } from '../../../core/services/notificacion.service';
import { CATEGORIAS_DTO } from '../../../../testing/datos-prueba';
import { esperar } from '../../../../testing/http-prueba';
import { AdminCategorias } from './admin-categorias';

describe('AdminCategorias', () => {
  let fixture: ComponentFixture<AdminCategorias>;
  let elemento: HTMLElement;
  let categorias: WritableSignal<Categoria[]>;
  let admin: {
    existeCategoria: jasmine.Spy;
    temasDeCategoria: jasmine.Spy;
    crearCategoria: jasmine.Spy;
    editarCategoria: jasmine.Spy;
    eliminarCategoria: jasmine.Spy;
  };
  let notificaciones: NotificacionService;
  let confirmar: jasmine.Spy;

  /** Temas por categoría: Tecnología 2, Videojuegos 2, Cine 1, Deportes y Música vacías. */
  const temasPorCategoria: Record<number, number> = { 1: 2, 2: 2, 3: 1 };

  beforeEach(async () => {
    categorias = signal(
      CATEGORIAS_DTO().map((c) => ({ ...c, descripcion: c.descripcion ?? '', icono: iconoDeCategoria(c.nombre) })),
    );
    admin = {
      existeCategoria: jasmine
        .createSpy('existeCategoria')
        .and.callFake((nombre: string, excluirId: number | null = null) =>
          categorias().some((c) => c.nombre.toLowerCase() === nombre.trim().toLowerCase() && c.id !== excluirId),
        ),
      temasDeCategoria: jasmine.createSpy('temasDeCategoria').and.callFake((id: number) => temasPorCategoria[id] ?? 0),
      crearCategoria: jasmine.createSpy('crearCategoria').and.resolveTo(exito('La categoría "Libros" quedó creada.')),
      editarCategoria: jasmine.createSpy('editarCategoria').and.resolveTo(exito('La categoría quedó actualizada.')),
      eliminarCategoria: jasmine.createSpy('eliminarCategoria').and.resolveTo(exito('La categoría "Deportes" fue eliminada.')),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AdminFacade, useValue: admin },
        { provide: ForoFacade, useValue: { categorias } },
      ],
    });
    notificaciones = TestBed.inject(NotificacionService);
    confirmar = spyOn(TestBed.inject(ConfirmacionService), 'confirmar').and.resolveTo(true);
    fixture = TestBed.createComponent(AdminCategorias);
    elemento = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  // ---- Ayudantes ----

  const campoNombre = () => elemento.querySelector<HTMLInputElement>('#ac-nombre')!;
  const campoDescripcion = () => elemento.querySelector<HTMLTextAreaElement>('#ac-descripcion')!;
  const botonEnviar = () => elemento.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const tituloFormulario = () => elemento.querySelector('#titulo-form-categoria')!.textContent!.trim();
  const errores = () => Array.from(elemento.querySelectorAll('form .invalid-feedback')).map((e) => e.textContent!.trim());
  const filas = () => Array.from(elemento.querySelectorAll<HTMLElement>('.lista-filas .fila'));
  const fila = (nombre: string) => filas().find((f) => f.querySelector('strong')?.textContent?.trim() === nombre)!;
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

  async function clic(boton: HTMLElement): Promise<void> {
    boton.click();
    await estabilizar();
  }

  /** Deja una operación de la fachada esperando hasta que la prueba la resuelva. */
  function pendiente(espia: jasmine.Spy): (r: Resultado) => void {
    let resolver!: (r: Resultado) => void;
    espia.and.returnValue(new Promise<Resultado>((r) => (resolver = r)));
    return (r) => resolver(r);
  }

  // ---- Pruebas ----

  describe('lista de categorías', () => {
    it('muestra cada categoría con su ícono, su descripción y la cantidad de temas', () => {
      expect(filas().length).toBe(5);

      const tecnologia = fila('Tecnología y Programación');
      expect(tecnologia.querySelector('.categoria-icono i')!.classList).toContain('bi-cpu');
      expect(tecnologia.textContent).toContain('Lenguajes y herramientas');
      expect(tecnologia.textContent).toContain('2 temas');

      const cine = fila('Cine y Series');
      expect(cine.querySelector('.categoria-icono i')!.classList).toContain('bi-film');
      expect(cine.textContent).toContain('Sin descripción');
      expect(cine.textContent).toContain('1 tema');
      expect(cine.textContent).not.toContain('1 temas');
    });

    it('tiene un botón de eliminar con el nombre de la categoría para lectores de pantalla', () => {
      expect(fila('Deportes').querySelector('[aria-label="Eliminar Deportes"]')).not.toBeNull();
    });
  });

  describe('formulario', () => {
    it('empieza en modo "Nueva categoría" sin botón de cancelar', () => {
      expect(tituloFormulario()).toBe('Nueva categoría');
      expect(botonEnviar().textContent).toContain('Crear categoría');
      expect(botonEnviar().disabled).toBeFalse();
      expect(Array.from(elemento.querySelectorAll('form button')).some((b) => b.textContent?.includes('Cancelar'))).toBeFalse();
    });

    it('cambia la vista previa del ícono mientras se escribe el nombre', () => {
      const vistaPrevia = () => elemento.querySelector('form .categoria-icono i')!.classList;
      expect(vistaPrevia()).toContain('bi-chat-square-text');

      escribir(campoNombre(), 'Libros y lectura');
      expect(vistaPrevia()).toContain('bi-book');

      escribir(campoNombre(), 'Música en vivo');
      expect(vistaPrevia()).toContain('bi-music-note-beamed');
    });

    it('muestra el error de campo obligatorio y no llama a la fachada si se envía vacío', async () => {
      await enviar();

      expect(errores()).toContain('Este campo es obligatorio.');
      expect(campoNombre().classList).toContain('is-invalid');
      expect(botonEnviar().disabled).toBeTrue();
      expect(admin.crearCategoria).not.toHaveBeenCalled();
    });

    it('valida el largo mínimo del nombre apenas se toca el campo', () => {
      escribir(campoNombre(), 'ab');

      expect(errores()).toEqual(['Debe tener al menos 3 caracteres.']);
      expect(campoNombre().classList).toContain('is-invalid');
    });

    it('rechaza un nombre formado solo por espacios', () => {
      escribir(campoNombre(), '     ');

      expect(errores()).toEqual(['El texto no puede tener solo espacios.']);
    });

    it('rechaza una descripción de más de 300 caracteres', () => {
      escribir(campoDescripcion(), 'x'.repeat(301));

      expect(errores()).toEqual(['No puede superar los 300 caracteres.']);
      expect(campoDescripcion().classList).toContain('is-invalid');
    });

    it('avisa que ya existe una categoría con ese nombre, sin distinguir mayúsculas', async () => {
      escribir(campoNombre(), 'videojuegos');
      await enviar();

      expect(errores()).toEqual(['Ya existe una categoría con ese nombre.']);
      expect(admin.crearCategoria).not.toHaveBeenCalled();
    });

    it('crea la categoría, avisa el éxito y limpia el formulario', async () => {
      escribir(campoNombre(), 'Libros');
      escribir(campoDescripcion(), 'Novelas, ensayos y recomendaciones');
      await enviar();

      expect(admin.crearCategoria).toHaveBeenCalledOnceWith({ nombre: 'Libros', descripcion: 'Novelas, ensayos y recomendaciones' });
      expect(admin.editarCategoria).not.toHaveBeenCalled();
      expect(ultimoAviso()).toEqual(jasmine.objectContaining({ tipo: 'exito', mensaje: 'La categoría "Libros" quedó creada.' }));
      expect(campoNombre().value).toBe('');
      expect(campoDescripcion().value).toBe('');
      expect(errores()).toEqual([]);
    });

    it('muestra el error del backend y conserva lo escrito si no se pudo crear', async () => {
      admin.crearCategoria.and.resolveTo(fallo('No se pudo conectar con el servidor.'));

      escribir(campoNombre(), 'Libros');
      await enviar();

      expect(ultimoAviso()).toEqual(jasmine.objectContaining({ tipo: 'error', mensaje: 'No se pudo conectar con el servidor.' }));
      expect(campoNombre().value).toBe('Libros');
      expect(tituloFormulario()).toBe('Nueva categoría');
    });

    it('deshabilita los botones y muestra un spinner mientras guarda', async () => {
      const resolver = pendiente(admin.crearCategoria);
      escribir(campoNombre(), 'Libros');
      await enviar();

      expect(botonEnviar().disabled).toBeTrue();
      expect(botonEnviar().querySelector('.spinner-border')).not.toBeNull();
      expect(filas().every((f) => Array.from(f.querySelectorAll('button')).every((b) => b.disabled))).toBeTrue();

      resolver(exito('La categoría "Libros" quedó creada.'));
      await estabilizar();

      expect(botonEnviar().disabled).toBeFalse();
      expect(botonEnviar().querySelector('.spinner-border')).toBeNull();
    });

    it('ignora un segundo envío mientras el primero sigue en curso', async () => {
      const resolver = pendiente(admin.crearCategoria);
      escribir(campoNombre(), 'Libros');
      await enviar();

      await fixture.componentInstance['guardar']();

      expect(admin.crearCategoria).toHaveBeenCalledTimes(1);
      resolver(exito('La categoría "Libros" quedó creada.'));
      await estabilizar();
    });
  });

  describe('edición', () => {
    it('carga la categoría en el formulario y marca su fila', async () => {
      await clic(fila('Videojuegos').querySelector<HTMLButtonElement>('.btn-outline-primary')!);

      expect(tituloFormulario()).toBe('Editar categoría');
      expect(campoNombre().value).toBe('Videojuegos');
      expect(campoDescripcion().value).toBe('Consolas y PC');
      expect(botonEnviar().textContent).toContain('Guardar cambios');
      expect(fila('Videojuegos').classList).toContain('fila-activa');
      expect(elemento.querySelector('.fila-activa strong')!.textContent).toBe('Videojuegos');
    });

    it('guarda los cambios con el id de la categoría sin chocar con su propio nombre', async () => {
      await clic(fila('Videojuegos').querySelector<HTMLButtonElement>('.btn-outline-primary')!);
      escribir(campoDescripcion(), 'Consolas, PC y juegos de mesa');
      await enviar();

      expect(admin.existeCategoria).toHaveBeenCalledWith('Videojuegos', 2);
      expect(admin.editarCategoria).toHaveBeenCalledOnceWith(2, { nombre: 'Videojuegos', descripcion: 'Consolas, PC y juegos de mesa' });
      expect(admin.crearCategoria).not.toHaveBeenCalled();
      expect(ultimoAviso()?.tipo).toBe('exito');
      expect(tituloFormulario()).toBe('Nueva categoría');
      expect(elemento.querySelector('.fila-activa')).toBeNull();
    });

    it('no deja renombrar con el nombre de otra categoría', async () => {
      await clic(fila('Videojuegos').querySelector<HTMLButtonElement>('.btn-outline-primary')!);
      escribir(campoNombre(), 'Deportes');
      await enviar();

      expect(errores()).toEqual(['Ya existe una categoría con ese nombre.']);
      expect(admin.editarCategoria).not.toHaveBeenCalled();
    });

    it('sigue en edición si el backend rechaza los cambios', async () => {
      admin.editarCategoria.and.resolveTo(fallo('La categoría no existe.'));
      await clic(fila('Videojuegos').querySelector<HTMLButtonElement>('.btn-outline-primary')!);
      await enviar();

      expect(ultimoAviso()).toEqual(jasmine.objectContaining({ tipo: 'error', mensaje: 'La categoría no existe.' }));
      expect(tituloFormulario()).toBe('Editar categoría');
    });

    it('cancelar vuelve al modo de creación con el formulario vacío', async () => {
      await clic(fila('Videojuegos').querySelector<HTMLButtonElement>('.btn-outline-primary')!);
      const cancelar = Array.from(elemento.querySelectorAll<HTMLButtonElement>('form button')).find((b) =>
        b.textContent?.includes('Cancelar'),
      )!;
      await clic(cancelar);

      expect(tituloFormulario()).toBe('Nueva categoría');
      expect(campoNombre().value).toBe('');
      expect(campoDescripcion().value).toBe('');
      expect(elemento.querySelector('.fila-activa')).toBeNull();
    });
  });

  describe('eliminación', () => {
    const botonEliminar = (nombre: string) => fila(nombre).querySelector<HTMLButtonElement>(`[aria-label="Eliminar ${nombre}"]`)!;
    const botonEditar = (nombre: string) => fila(nombre).querySelector<HTMLButtonElement>('.btn-outline-primary')!;

    it('no deja eliminar una categoría con temas y avisa cuántos tiene', async () => {
      await clic(botonEliminar('Tecnología y Programación'));

      expect(confirmar).not.toHaveBeenCalled();
      expect(admin.eliminarCategoria).not.toHaveBeenCalled();
      expect(ultimoAviso()).toEqual(
        jasmine.objectContaining({
          tipo: 'error',
          mensaje: '"Tecnología y Programación" tiene 2 temas. Solo se eliminan categorías vacías.',
        }),
      );
    });

    it('usa el singular cuando la categoría tiene un solo tema', async () => {
      await clic(botonEliminar('Cine y Series'));

      expect(ultimoAviso()?.mensaje).toBe('"Cine y Series" tiene 1 tema. Solo se eliminan categorías vacías.');
    });

    it('pide confirmación y no elimina si se cancela', async () => {
      confirmar.and.resolveTo(false);

      await clic(botonEliminar('Deportes'));

      expect(confirmar).toHaveBeenCalledOnceWith({
        titulo: 'Eliminar categoría',
        mensaje: 'Vas a eliminar la categoría "Deportes". Esta acción no se puede deshacer.',
        textoConfirmar: 'Eliminar',
        peligro: true,
      });
      expect(admin.eliminarCategoria).not.toHaveBeenCalled();
      expect(notificaciones.avisos()).toEqual([]);
    });

    it('elimina la categoría vacía cuando se confirma', async () => {
      await clic(botonEliminar('Deportes'));

      expect(admin.eliminarCategoria).toHaveBeenCalledOnceWith(4);
      expect(ultimoAviso()).toEqual(jasmine.objectContaining({ tipo: 'exito', mensaje: 'La categoría "Deportes" fue eliminada.' }));
    });

    it('limpia el formulario si se elimina la categoría que se estaba editando', async () => {
      await clic(botonEditar('Deportes'));
      await clic(botonEliminar('Deportes'));

      expect(tituloFormulario()).toBe('Nueva categoría');
      expect(campoNombre().value).toBe('');
    });

    it('sigue editando si se elimina otra categoría', async () => {
      await clic(botonEditar('Música'));
      await clic(botonEliminar('Deportes'));

      expect(admin.eliminarCategoria).toHaveBeenCalledOnceWith(4);
      expect(tituloFormulario()).toBe('Editar categoría');
      expect(campoNombre().value).toBe('Música');
    });

    it('mantiene la edición y muestra el error si el backend no elimina', async () => {
      admin.eliminarCategoria.and.resolveTo(fallo('No se puede eliminar: la categoría tiene 1 tema.'));
      await clic(botonEditar('Deportes'));
      await clic(botonEliminar('Deportes'));

      expect(ultimoAviso()).toEqual(jasmine.objectContaining({ tipo: 'error' }));
      expect(tituloFormulario()).toBe('Editar categoría');
      expect(campoNombre().value).toBe('Deportes');
    });
  });
});
