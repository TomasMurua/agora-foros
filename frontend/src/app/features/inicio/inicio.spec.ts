import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthFacade } from '../../core/facades/auth.facade';
import { ForoFacade } from '../../core/facades/foro.facade';
import { Categoria, ResumenTema } from '../../core/models/foro.model';
import { CATEGORIAS_DTO, temaDto } from '../../../testing/datos-prueba';
import { Inicio } from './inicio';

describe('Inicio', () => {
  let fixture: ComponentFixture<Inicio>;
  let el: HTMLElement;

  const categorias: Categoria[] = [
    ...CATEGORIAS_DTO().map((c) => ({ ...c, descripcion: c.descripcion ?? '', icono: 'tag' })),
    { id: 6, nombre: 'Cocina', descripcion: 'Recetas', icono: 'egg', cantidadTemas: 0, fechaCreacion: '2026-11-01T09:00:00' },
  ];
  const resumen = (id: number, cambios = {}): ResumenTema => ({
    tema: temaDto(id, cambios),
    categoria: categorias[0],
    comentarios: 1,
  });

  const foro = {
    listo: signal(false),
    categorias: signal(categorias),
    estadisticas: signal({ temas: 6, comentarios: 9, categorias: 5 }),
    temasPopulares: signal([resumen(2), resumen(1)]),
    temasRecientes: signal([resumen(5, { autor: 'moderador' }), resumen(4)]),
    temasEnCategoria: jasmine.createSpy('temasEnCategoria').and.callFake((id: number) => id * 2),
  };
  const auth = { estaAutenticado: signal(false) };

  const textos = (selector: string): string[] =>
    Array.from(el.querySelectorAll(selector)).map((n) => n.textContent!.trim());

  beforeEach(() => {
    foro.listo.set(false);
    auth.estaAutenticado.set(false);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: ForoFacade, useValue: foro }, { provide: AuthFacade, useValue: auth }],
    });
    fixture = TestBed.createComponent(Inicio);
    fixture.detectChanges();
    el = fixture.nativeElement;
  });

  it('mientras cargan los datos muestra marcadores y spinners', () => {
    expect(el.querySelector('.hero-cifras')?.getAttribute('aria-busy')).toBe('true');
    expect(el.querySelectorAll('.hero-cifras .placeholder').length).toBe(3);
    expect(textos('app-cargando')).toEqual(['Cargando categorías...', 'Cargando temas...', 'Cargando temas...']);
    expect(el.querySelector('app-categoria-card')).toBeNull();
    expect(el.querySelector('app-tema-card')).toBeNull();
  });

  describe('con los datos del foro cargados', () => {
    beforeEach(() => {
      foro.listo.set(true);
      fixture.detectChanges();
    });

    it('muestra las cifras del foro', () => {
      expect(el.querySelector('.hero-cifras')?.getAttribute('aria-busy')).toBe('false');
      expect(textos('.hero-cifras dd')).toEqual(['6', '9', '5']);
      expect(el.querySelector('app-cargando')).toBeNull();
    });

    it('muestra una tarjeta por categoría con su cantidad de temas', () => {
      const tarjetas = el.querySelectorAll('app-categoria-card');
      expect(tarjetas.length).toBe(6);
      expect(tarjetas[1].querySelector('.categoria-conteo')?.textContent?.trim()).toBe('4 temas');
      expect(foro.temasEnCategoria).toHaveBeenCalledWith(2);
    });

    it('asigna un tono a cada categoría y vuelve a empezar la paleta en la sexta', () => {
      const tonos = Array.from(el.querySelectorAll<HTMLElement>('a.categoria-card')).map((a) => a.style.getPropertyValue('--tono'));
      expect(tonos).toEqual([
        'var(--ag-terracota)',
        'var(--ag-egeo)',
        'var(--ag-ocre)',
        'var(--ag-olivo)',
        'var(--ag-uva)',
        'var(--ag-terracota)',
      ]);
    });

    it('lista los temas populares y los recién publicados', () => {
      expect(textos('app-tema-card .tema-card-titulo')).toEqual(['Tema de prueba 2', 'Tema de prueba 1']);
      const recientes = el.querySelectorAll('.lista-recientes li');
      expect(recientes.length).toBe(2);
      expect(recientes[0].querySelector('a')?.getAttribute('href')).toBe('/temas/5');
      expect(recientes[0].querySelector('span')?.textContent).toBe('moderador · Tecnología y Programación');
    });
  });

  it('a una visita le ofrece crear su cuenta', () => {
    const boton = el.querySelector<HTMLAnchorElement>('.hero a.btn-primary')!;
    expect(boton.textContent?.trim()).toBe('Crear mi cuenta');
    expect(boton.getAttribute('href')).toBe('/registro');
  });

  it('a una persona con sesión le ofrece publicar un tema', () => {
    auth.estaAutenticado.set(true);
    fixture.detectChanges();

    const boton = el.querySelector<HTMLAnchorElement>('.hero a.btn-primary')!;
    expect(boton.textContent?.trim()).toBe('Publicar un tema');
    expect(boton.getAttribute('href')).toBe('/temas/nuevo');
  });
});
