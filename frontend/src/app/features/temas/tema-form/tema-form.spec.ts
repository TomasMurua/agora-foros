import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { ForoFacade } from '../../../core/facades/foro.facade';
import { Categoria, Tema } from '../../../core/models/foro.model';
import { Resultado, exito, fallo } from '../../../core/models/resultado.model';
import { NotificacionService } from '../../../core/services/notificacion.service';
import { CATEGORIAS_DTO, temaDto } from '../../../../testing/datos-prueba';
import { esperar } from '../../../../testing/http-prueba';
import { TemaForm } from './tema-form';

describe('TemaForm', () => {
  let fixture: ComponentFixture<TemaForm>;
  let el: HTMLElement;
  let router: Router;
  let notificaciones: NotificacionService;

  const categorias: Categoria[] = CATEGORIAS_DTO().map((c) => ({ ...c, descripcion: c.descripcion ?? '', icono: 'tag' }));
  const TITULO = 'Qué framework recomiendan para una API REST';
  const CONTENIDO = 'Estoy armando un backend y quiero comparar opciones antes de empezar.';

  const foro = {
    listo: signal(true),
    categorias: signal(categorias),
    categoriaPorId: (id: number) => categorias.find((c) => c.id === id),
    temaPorId: jasmine.createSpy('temaPorId'),
    puedeEditarTema: jasmine.createSpy('puedeEditarTema'),
    publicarTema: jasmine.createSpy('publicarTema'),
    editarTema: jasmine.createSpy('editarTema'),
  };

  const campo = <T extends HTMLElement>(id: string): T => el.querySelector<T>(`#${id}`)!;
  const botonEnviar = (): HTMLButtonElement => el.querySelector('button[type="submit"]')!;
  const errores = (): string[] =>
    Array.from(el.querySelectorAll('app-campo-error')).map((e) => e.textContent!.trim()).filter(Boolean);

  function crear(entradas: { id?: string; categoria?: string } = {}): void {
    fixture = TestBed.createComponent(TemaForm);
    for (const [nombre, valor] of Object.entries(entradas)) {
      fixture.componentRef.setInput(nombre, valor);
    }
    fixture.detectChanges();
    el = fixture.nativeElement;
  }

  function escribir(id: string, texto: string): void {
    const input = campo<HTMLInputElement | HTMLTextAreaElement>(id);
    input.value = texto;
    input.dispatchEvent(new Event('input'));
  }

  function elegirCategoria(indice: number): void {
    const select = campo<HTMLSelectElement>('t-categoria');
    select.selectedIndex = indice;
    select.dispatchEvent(new Event('change'));
  }

  function llenarFormulario(): void {
    escribir('t-titulo', `  ${TITULO}  `);
    elegirCategoria(2);
    escribir('t-contenido', CONTENIDO);
    fixture.detectChanges();
  }

  async function enviar(): Promise<void> {
    botonEnviar().click();
    fixture.detectChanges();
    await esperar();
    fixture.detectChanges();
  }

  function pendiente<T>(): { promesa: Promise<T>; resolver: (valor: T) => void } {
    let resolver!: (valor: T) => void;
    const promesa = new Promise<T>((r) => (resolver = r));
    return { promesa, resolver };
  }

  beforeEach(() => {
    foro.listo.set(true);
    foro.temaPorId.calls.reset();
    foro.puedeEditarTema.calls.reset();
    foro.temaPorId.and.returnValue(undefined);
    foro.puedeEditarTema.and.returnValue(true);
    foro.publicarTema.calls.reset();
    foro.editarTema.calls.reset();
    foro.publicarTema.and.resolveTo(exito('Tema publicado.', temaDto(9)));
    foro.editarTema.and.resolveTo(exito('Cambios guardados.', temaDto(3)));
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: ForoFacade, useValue: foro }] });
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    notificaciones = TestBed.inject(NotificacionService);
    spyOn(notificaciones, 'error').and.callThrough();
  });

  describe('publicar un tema nuevo', () => {
    it('espera a que el foro esté listo antes de mostrar el formulario', () => {
      foro.listo.set(false);
      crear();

      expect(el.querySelector('app-cargando')?.textContent?.trim()).toBe('Cargando las categorías...');
      expect(el.querySelector('form')).toBeNull();

      foro.listo.set(true);
      fixture.detectChanges();

      expect(el.querySelector('form')).not.toBeNull();
      expect(el.querySelector('h1')?.textContent).toBe('Abre una conversación');
      expect(botonEnviar().textContent?.trim()).toBe('Publicar tema');
    });

    it('preselecciona la categoría que llega en la URL', () => {
      crear({ categoria: '3' });

      expect(campo<HTMLSelectElement>('t-categoria').selectedOptions[0].textContent).toBe('Cine y Series');
    });

    it('ignora una categoría de la URL que no existe', () => {
      crear({ categoria: '99' });

      expect(campo<HTMLSelectElement>('t-categoria').selectedIndex).toBe(0);
      expect(el.querySelector('a.btn-outline-secondary')?.getAttribute('href')).toBe('/explorar');
    });

    it('no publica un formulario vacío: marca los campos y avisa', async () => {
      crear();
      await enviar();

      expect(foro.publicarTema).not.toHaveBeenCalled();
      expect(notificaciones.error).toHaveBeenCalledWith('Revisa los campos marcados antes de publicar.');
      expect(errores()).toEqual(['Este campo es obligatorio.', 'Elige la categoría del tema.', 'Este campo es obligatorio.']);
      expect(campo('t-titulo').classList).toContain('is-invalid');
      expect(campo('t-categoria').classList).toContain('is-invalid');
      expect(botonEnviar().disabled).toBeTrue();
    });

    it('valida el largo mínimo del título y del contenido', async () => {
      crear();
      escribir('t-titulo', 'Hola');
      escribir('t-contenido', 'Muy corto');
      campo('t-titulo').dispatchEvent(new Event('blur'));
      fixture.detectChanges();

      expect(campo('t-titulo').classList).toContain('is-invalid');
      expect(campo('t-contenido').classList).not.toContain('is-invalid');

      await enviar();
      expect(errores()).toEqual([
        'Debe tener al menos 5 caracteres.',
        'Elige la categoría del tema.',
        'Debe tener al menos 20 caracteres.',
      ]);
    });

    it('publica el tema y lleva a su página', async () => {
      crear();
      llenarFormulario();
      await enviar();

      expect(foro.publicarTema).toHaveBeenCalledOnceWith({ titulo: `  ${TITULO}  `, categoriaId: 2, contenido: CONTENIDO });
      expect(notificaciones.avisos()).toEqual([jasmine.objectContaining({ tipo: 'exito', mensaje: 'Tema publicado.' })]);
      expect(router.navigate).toHaveBeenCalledOnceWith(['/temas', 9]);
    });

    it('deshabilita el botón y muestra "Publicando..." mientras espera, sin enviar dos veces', async () => {
      const respuesta = pendiente<Resultado<Tema>>();
      foro.publicarTema.and.returnValue(respuesta.promesa);
      crear();
      llenarFormulario();

      botonEnviar().click();
      fixture.detectChanges();
      expect(botonEnviar().disabled).toBeTrue();
      expect(botonEnviar().textContent?.trim()).toBe('Publicando...');

      await fixture.componentInstance['guardar']();
      expect(foro.publicarTema).toHaveBeenCalledTimes(1);

      respuesta.resolver(exito('Tema publicado.', temaDto(9)));
      await esperar();
      fixture.detectChanges();
      expect(botonEnviar().disabled).toBeFalse();
      expect(botonEnviar().textContent?.trim()).toBe('Publicar tema');
    });

    it('si ms-foro rechaza el tema muestra el error y se queda en el formulario', async () => {
      foro.publicarTema.and.resolveTo(fallo('El título ya existe en esta categoría.'));
      crear();
      llenarFormulario();
      await enviar();

      expect(notificaciones.avisos()).toEqual([jasmine.objectContaining({ tipo: 'error', mensaje: 'El título ya existe en esta categoría.' })]);
      expect(router.navigate).not.toHaveBeenCalled();
      expect(botonEnviar().disabled).toBeFalse();
    });

    it('no navega si la respuesta exitosa no trae el tema', async () => {
      foro.publicarTema.and.resolveTo(exito('Tema publicado.'));
      crear();
      llenarFormulario();
      await enviar();

      expect(router.navigate).not.toHaveBeenCalled();
    });
  });

  describe('editar un tema', () => {
    const tema = temaDto(3, { categoriaId: 2, titulo: 'Título original', contenido: 'Contenido original del tema, largo.' });

    beforeEach(() => foro.temaPorId.and.returnValue(tema));

    it('llena el formulario con los datos del tema', () => {
      crear({ id: '3' });

      expect(foro.temaPorId).toHaveBeenCalledWith(3);
      expect(el.querySelector('h1')?.textContent).toBe('Edita tu tema');
      expect(campo<HTMLInputElement>('t-titulo').value).toBe('Título original');
      expect(campo<HTMLSelectElement>('t-categoria').selectedOptions[0].textContent).toBe('Videojuegos');
      expect(campo<HTMLTextAreaElement>('t-contenido').value).toBe('Contenido original del tema, largo.');
      expect(botonEnviar().textContent?.trim()).toBe('Guardar cambios');
      expect(el.querySelector('a.btn-outline-secondary')?.getAttribute('href')).toBe('/temas/3');
    });

    it('muestra "Cargando el tema..." y llena el formulario una sola vez', () => {
      foro.listo.set(false);
      crear({ id: '3' });
      expect(el.querySelector('app-cargando')?.textContent?.trim()).toBe('Cargando el tema...');

      foro.listo.set(true);
      fixture.detectChanges();
      escribir('t-titulo', 'Título que la persona ya cambió');

      // Si el foro se recarga, no se pisa lo que la persona escribió.
      foro.listo.set(false);
      fixture.detectChanges();
      foro.listo.set(true);
      fixture.detectChanges();

      expect(foro.temaPorId).toHaveBeenCalledTimes(1);
      expect(campo<HTMLInputElement>('t-titulo').value).toBe('Título que la persona ya cambió');
    });

    it('guarda los cambios con el id de la ruta y vuelve al tema', async () => {
      crear({ id: '3' });
      escribir('t-titulo', 'Título corregido');
      fixture.detectChanges();

      botonEnviar().click();
      fixture.detectChanges();
      expect(botonEnviar().textContent?.trim()).toBe('Guardando...');
      await esperar();

      expect(foro.editarTema).toHaveBeenCalledOnceWith(3, {
        titulo: 'Título corregido',
        categoriaId: 2,
        contenido: 'Contenido original del tema, largo.',
      });
      expect(foro.publicarTema).not.toHaveBeenCalled();
      expect(router.navigate).toHaveBeenCalledOnceWith(['/temas', 3]);
    });

    it('si el tema no existe avisa y vuelve a explorar', () => {
      foro.temaPorId.and.returnValue(undefined);
      crear({ id: '99' });

      expect(notificaciones.error).toHaveBeenCalledWith('El tema no existe.');
      expect(router.navigate).toHaveBeenCalledOnceWith(['/explorar']);
      expect(el.querySelector('form')).toBeNull();
    });

    it('si la persona no es la autora avisa y la devuelve al tema', () => {
      foro.puedeEditarTema.and.returnValue(false);
      crear({ id: '3' });

      expect(foro.puedeEditarTema).toHaveBeenCalledWith(tema);
      expect(notificaciones.error).toHaveBeenCalledWith('Solo el autor puede editar este tema.');
      expect(router.navigate).toHaveBeenCalledOnceWith(['/temas', 3]);
      expect(el.querySelector('form')).toBeNull();
    });
  });
});
