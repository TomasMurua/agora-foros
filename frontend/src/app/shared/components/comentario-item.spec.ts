import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Comentario } from '../../core/models/foro.model';
import { comentarioDto } from '../../../testing/datos-prueba';
import { ComentarioItem, PermisosComentario } from './comentario-item';

describe('ComentarioItem', () => {
  let fixture: ComponentFixture<ComentarioItem>;
  let el: HTMLElement;

  const SIN_PERMISOS: PermisosComentario = { editar: false, eliminar: false, reportar: false, moderar: false };

  const botones = (): HTMLButtonElement[] => Array.from(el.querySelectorAll('.comentario-acciones button'));
  const boton = (texto: string): HTMLButtonElement | undefined =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.trim() === texto);
  const areaEdicion = (): HTMLTextAreaElement | null => el.querySelector('form textarea');

  function crear(comentario: Comentario, entradas: Record<string, unknown> = {}): void {
    fixture = TestBed.createComponent(ComentarioItem);
    fixture.componentRef.setInput('comentario', comentario);
    for (const [nombre, valor] of Object.entries(entradas)) {
      fixture.componentRef.setInput(nombre, valor);
    }
    fixture.detectChanges();
    el = fixture.nativeElement;
  }

  function escribir(texto: string): void {
    const area = areaEdicion()!;
    area.value = texto;
    area.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  it('muestra el autor, el contenido y el avatar del comentario', () => {
    crear(comentarioDto(1, 2), { colorAutor: '#265077' });

    expect(el.querySelector('article')?.id).toBe('comentario-1');
    expect(el.querySelector('header strong')?.textContent).toBe('matias.soto');
    expect(el.querySelector('.comentario-texto')?.textContent).toBe('Comentario 1 del tema 2');
    expect(el.querySelector('app-avatar span')?.textContent?.trim()).toBe('MS');
    expect(el.querySelector('time')?.getAttribute('datetime')).toBe('2026-11-02T13:01:00');
  });

  it('sin permisos no muestra la barra de acciones', () => {
    crear(comentarioDto(1, 2));
    expect(el.querySelector('.comentario-acciones')).toBeNull();
  });

  it('marca al autor del tema y los comentarios editados', () => {
    crear(comentarioDto(1, 2, { fechaActualizacion: '2026-11-03T10:00:00' }), { esAutorTema: true });

    expect(el.querySelector('header')?.textContent).toContain('Autor del tema');
    expect(el.querySelector('header')?.textContent).toContain('(editado)');
  });

  it('reemplaza el comentario baneado por un aviso si quien mira no modera', () => {
    crear(comentarioDto(1, 2, { baneado: true }), { permisos: { ...SIN_PERMISOS, reportar: true } });

    expect(el.querySelector('.comentario-moderado')?.textContent).toContain('Contenido moderado');
    expect(el.querySelector('article')).toBeNull();
    expect(el.textContent).not.toContain('Comentario 1 del tema 2');
  });

  it('al moderador le muestra el comentario baneado con su etiqueta y el botón Restaurar', () => {
    crear(comentarioDto(1, 2, { baneado: true }), { permisos: { ...SIN_PERMISOS, moderar: true } });
    const restaurar = jasmine.createSpy('restaurar');
    fixture.componentInstance.restaurar.subscribe(restaurar);

    expect(el.querySelector('article')?.classList).toContain('comentario-baneado');
    expect(el.querySelector('.estado-baneado')?.textContent).toContain('Baneado');
    expect(boton('Banear')).toBeUndefined();

    boton('Restaurar')!.click();
    expect(restaurar).toHaveBeenCalledTimes(1);
  });

  it('al moderador le ofrece banear un comentario visible', () => {
    crear(comentarioDto(1, 2), { permisos: { ...SIN_PERMISOS, moderar: true } });
    const banear = jasmine.createSpy('banear');
    fixture.componentInstance.banear.subscribe(banear);

    boton('Banear')!.click();
    expect(banear).toHaveBeenCalledTimes(1);
    expect(boton('Restaurar')).toBeUndefined();
  });

  it('emite reportar y eliminar cuando la persona usa esos botones', () => {
    crear(comentarioDto(1, 2), { permisos: { ...SIN_PERMISOS, reportar: true, eliminar: true } });
    const reportar = jasmine.createSpy('reportar');
    const eliminar = jasmine.createSpy('eliminar');
    fixture.componentInstance.reportar.subscribe(reportar);
    fixture.componentInstance.eliminar.subscribe(eliminar);

    expect(botones().map((b) => b.textContent?.trim())).toEqual(['Eliminar', 'Reportar']);
    boton('Reportar')!.click();
    boton('Eliminar')!.click();

    expect(reportar).toHaveBeenCalledTimes(1);
    expect(eliminar).toHaveBeenCalledTimes(1);
  });

  it('deja el botón Reportado deshabilitado si ya lo reportó', () => {
    crear(comentarioDto(1, 2), { permisos: { ...SIN_PERMISOS, reportar: true }, reportado: true });

    expect(boton('Reportado')?.disabled).toBeTrue();
    expect(boton('Reportar')).toBeUndefined();
  });

  describe('edición', () => {
    let editar: jasmine.Spy;

    beforeEach(() => {
      crear(comentarioDto(1, 2), { permisos: { ...SIN_PERMISOS, editar: true } });
      editar = jasmine.createSpy('editar');
      fixture.componentInstance.editar.subscribe(editar);
      boton('Editar')!.click();
      fixture.detectChanges();
    });

    it('abre el formulario con el texto actual y oculta las acciones', () => {
      expect(areaEdicion()?.value).toBe('Comentario 1 del tema 2');
      expect(el.querySelector('.comentario-texto')).toBeNull();
      expect(el.querySelector('.comentario-acciones')).toBeNull();
      expect(el.querySelector('app-contador-caracteres')?.textContent).toContain('caracteres disponibles');
    });

    it('cancelar vuelve a mostrar el comentario sin emitir nada', () => {
      boton('Cancelar')!.click();
      fixture.detectChanges();

      expect(areaEdicion()).toBeNull();
      expect(el.querySelector('.comentario-texto')?.textContent).toBe('Comentario 1 del tema 2');
      expect(editar).not.toHaveBeenCalled();
    });

    it('no guarda un comentario vacío: muestra el error y deshabilita Guardar', () => {
      escribir('');
      boton('Guardar')!.click();
      fixture.detectChanges();

      expect(editar).not.toHaveBeenCalled();
      expect(el.querySelector('app-campo-error')?.textContent).toContain('Este campo es obligatorio.');
      expect(areaEdicion()?.classList).toContain('is-invalid');
      expect(boton('Guardar')?.disabled).toBeTrue();
    });

    it('no guarda un texto con solo espacios', () => {
      escribir('     ');
      boton('Guardar')!.click();
      fixture.detectChanges();

      expect(editar).not.toHaveBeenCalled();
      expect(el.querySelector('app-campo-error')?.textContent).toContain('El texto no puede tener solo espacios.');
    });

    it('emite el texto sin espacios sobrantes y cierra el formulario', () => {
      escribir('  Texto corregido  ');
      boton('Guardar')!.click();
      fixture.detectChanges();

      expect(editar).toHaveBeenCalledOnceWith('Texto corregido');
      expect(areaEdicion()).toBeNull();
    });
  });
});
