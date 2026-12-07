import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Categoria, ResumenTema } from '../../core/models/foro.model';
import { temaDto } from '../../../testing/datos-prueba';
import { TemaCard } from './tema-card';

describe('TemaCard', () => {
  let fixture: ComponentFixture<TemaCard>;
  let el: HTMLElement;

  const categoria: Categoria = {
    id: 1,
    nombre: 'Tecnología y Programación',
    descripcion: 'Lenguajes y herramientas',
    icono: 'cpu',
    cantidadTemas: 2,
    fechaCreacion: '2026-11-01T09:00:00',
  };

  function crear(resumen: ResumenTema, mostrarExtracto?: boolean): void {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    fixture = TestBed.createComponent(TemaCard);
    fixture.componentRef.setInput('resumen', resumen);
    if (mostrarExtracto !== undefined) {
      fixture.componentRef.setInput('mostrarExtracto', mostrarExtracto);
    }
    fixture.detectChanges();
    el = fixture.nativeElement;
  }

  it('muestra el título con enlace al tema, el extracto y los datos del autor', () => {
    crear({ tema: temaDto(2, { vistas: 1, autor: 'matias.soto' }), categoria, comentarios: 3 });

    const titulo = el.querySelector<HTMLAnchorElement>('.tema-card-titulo a')!;
    expect(titulo.textContent).toBe('Tema de prueba 2');
    expect(titulo.getAttribute('href')).toBe('/temas/2');
    expect(el.querySelector('.tema-card-extracto')?.textContent).toContain('Contenido del tema de prueba número 2');
    const meta = el.querySelector('.tema-card-meta')!.textContent!;
    expect(meta).toContain('matias.soto');
    expect(meta).toContain('1 vista');
    expect(meta).toContain('3 comentarios');
  });

  it('muestra la categoría como enlace con su ícono', () => {
    crear({ tema: temaDto(1), categoria, comentarios: 1 });

    const chip = el.querySelector<HTMLAnchorElement>('a.chip-categoria')!;
    expect(chip.getAttribute('href')).toBe('/categorias/1');
    expect(chip.textContent).toContain('Tecnología y Programación');
    expect(chip.querySelector('i')?.classList).toContain('bi-cpu');
    expect(el.querySelector('.tema-card-meta')?.textContent).toContain('1 comentario');
    expect(el.querySelector('.tema-card-meta')?.textContent).not.toContain('1 comentarios');
  });

  it('omite la categoría si no la conoce y el estado si el tema está abierto', () => {
    crear({ tema: temaDto(1), categoria: undefined, comentarios: 0 });

    expect(el.querySelector('a.chip-categoria')).toBeNull();
    expect(el.querySelector('app-estado-badge')).toBeNull();
    expect(el.querySelector('article')?.classList).not.toContain('tema-card-baneado');
  });

  it('marca el tema cerrado con su etiqueta', () => {
    crear({ tema: temaDto(3, { estado: 'CERRADO' }), categoria, comentarios: 0 });

    expect(el.querySelector('app-estado-badge')?.textContent?.trim()).toBe('Cerrado');
  });

  it('resalta el tema baneado', () => {
    crear({ tema: temaDto(7, { estado: 'BANEADO' }), categoria, comentarios: 0 });

    expect(el.querySelector('article')?.classList).toContain('tema-card-baneado');
    expect(el.querySelector('app-estado-badge')?.textContent?.trim()).toBe('Baneado');
  });

  it('oculta el extracto cuando se pide', () => {
    crear({ tema: temaDto(1), categoria, comentarios: 0 }, false);
    expect(el.querySelector('.tema-card-extracto')).toBeNull();
  });
});
