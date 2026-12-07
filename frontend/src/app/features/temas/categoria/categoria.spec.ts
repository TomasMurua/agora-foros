import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthFacade } from '../../../core/facades/auth.facade';
import { ForoFacade } from '../../../core/facades/foro.facade';
import { Categoria, ResumenTema, Tema } from '../../../core/models/foro.model';
import { CATEGORIAS_DTO, TEMAS_DTO } from '../../../../testing/datos-prueba';
import { CategoriaPagina } from './categoria';

describe('CategoriaPagina', () => {
  let fixture: ComponentFixture<CategoriaPagina>;
  let el: HTMLElement;

  const categorias: Categoria[] = CATEGORIAS_DTO().map((c) => ({ ...c, descripcion: c.descripcion ?? '', icono: 'tag' }));

  /** Fachada falsa: lee los mismos signals que la real, así la vista reacciona a los cambios. */
  const temas = signal<Tema[]>([]);
  const foro = {
    listo: signal(true),
    categorias: signal(categorias),
    categoriaPorId: (id: number) => categorias.find((c) => c.id === id),
    temasDeCategoria: (id: number): ResumenTema[] =>
      temas()
        .filter((t) => t.categoriaId === id)
        .map((tema) => ({ tema, categoria: categorias.find((c) => c.id === id), comentarios: tema.cantidadComentarios })),
    temasEnCategoria: (id: number) => temas().filter((t) => t.categoriaId === id).length,
  };
  const auth = { estaAutenticado: signal(false) };

  function crear(id: string | number): void {
    fixture = TestBed.createComponent(CategoriaPagina);
    fixture.componentRef.setInput('id', id);
    fixture.detectChanges();
    el = fixture.nativeElement;
  }

  beforeEach(() => {
    foro.listo.set(true);
    temas.set(TEMAS_DTO());
    auth.estaAutenticado.set(false);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: ForoFacade, useValue: foro }, { provide: AuthFacade, useValue: auth }],
    });
  });

  it('muestra el spinner mientras cargan las categorías', () => {
    foro.listo.set(false);
    crear(2);

    expect(el.querySelector('app-cargando')?.textContent?.trim()).toBe('Cargando la categoría...');
    expect(el.querySelector('h1')).toBeNull();
  });

  it('muestra la categoría con su descripción y la ruta de navegación', () => {
    crear('2');

    expect(el.querySelector('h1')?.textContent).toBe('Videojuegos');
    expect(el.querySelector('.bajada-pagina')?.textContent).toBe('Consolas y PC');
    expect(el.querySelector('.breadcrumb-item.active')?.textContent).toBe('Videojuegos');
    expect(el.querySelector('.categoria-icono-grande i')?.classList).toContain('bi-tag');
  });

  it('lista solo los temas de la categoría', () => {
    crear(2);

    const titulos = Array.from(el.querySelectorAll('app-tema-card .tema-card-titulo')).map((t) => t.textContent?.trim());
    expect(titulos).toEqual(['Tema de prueba 2', 'Tema de prueba 4']);
  });

  it('en el panel lateral lista las otras categorías con su cantidad de temas', () => {
    crear(2);

    const otras = Array.from(el.querySelectorAll('.lista-categorias li'));
    expect(otras.length).toBe(4);
    expect(otras.map((li) => li.querySelector('a')?.textContent)).not.toContain('Videojuegos');
    expect(otras[0].querySelector('a')?.getAttribute('href')).toBe('/categorias/1');
    expect(otras[0].querySelector('.badge')?.textContent).toBe('2');
  });

  it('avisa cuando la categoría todavía no tiene temas', () => {
    crear(4);

    expect(el.querySelector('app-tema-card')).toBeNull();
    expect(el.querySelector('app-estado-vacio h3')?.textContent).toBe('Todavía no hay temas aquí');
  });

  it('a una visita le pide iniciar sesión para publicar', () => {
    crear(2);

    const boton = el.querySelector<HTMLAnchorElement>('.cabecera-categoria a.btn')!;
    expect(boton.textContent?.trim()).toBe('Inicia sesión para publicar');
    expect(boton.getAttribute('href')).toBe('/iniciar-sesion');
  });

  it('a una persona con sesión le ofrece publicar con la categoría ya elegida', () => {
    auth.estaAutenticado.set(true);
    crear(2);

    const boton = el.querySelector<HTMLAnchorElement>('.cabecera-categoria a.btn')!;
    expect(boton.textContent?.trim()).toBe('Publicar aquí');
    expect(boton.getAttribute('href')).toBe('/temas/nuevo?categoria=2');
  });

  it('muestra un aviso si la categoría no existe', () => {
    crear(99);

    expect(el.querySelector('app-estado-vacio h3')?.textContent).toBe('La categoría no existe');
    expect(el.querySelector('app-estado-vacio img')?.getAttribute('src')).toBe('ilustraciones/no-encontrado.svg');
    expect(el.querySelector('app-estado-vacio a')?.getAttribute('href')).toBe('/explorar');
  });
});
