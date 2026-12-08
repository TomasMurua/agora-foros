import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Categoria } from '../../core/models/foro.model';
import { CategoriaCard } from './categoria-card';

describe('CategoriaCard', () => {
  let fixture: ComponentFixture<CategoriaCard>;

  const categoria: Categoria = {
    id: 2,
    nombre: 'Videojuegos',
    descripcion: 'Consolas y PC',
    icono: 'controller',
    cantidadTemas: 2,
    fechaCreacion: '2026-11-01T09:00:00',
  };

  const enlace = (): HTMLAnchorElement => fixture.nativeElement.querySelector('a.categoria-card');

  function crear(entradas: Record<string, unknown> = {}): void {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    fixture = TestBed.createComponent(CategoriaCard);
    fixture.componentRef.setInput('categoria', categoria);
    for (const [nombre, valor] of Object.entries(entradas)) {
      fixture.componentRef.setInput(nombre, valor);
    }
    fixture.detectChanges();
  }

  it('enlaza a la página de la categoría y muestra su nombre, descripción e ícono', () => {
    crear({ temas: 3 });

    expect(enlace().getAttribute('href')).toBe('/categorias/2');
    expect(enlace().querySelector('.categoria-nombre')?.textContent).toBe('Videojuegos');
    expect(enlace().querySelector('.categoria-descripcion')?.textContent).toBe('Consolas y PC');
    expect(enlace().querySelector('i.bi')?.classList).toContain('bi-controller');
  });

  it('escribe "tema" en singular cuando hay uno solo', () => {
    crear({ temas: 1 });
    expect(enlace().querySelector('.categoria-conteo')?.textContent?.trim()).toBe('1 tema');
  });

  it('escribe "temas" en plural y parte en cero', () => {
    crear();
    expect(enlace().querySelector('.categoria-conteo')?.textContent?.trim()).toBe('0 temas');
  });

  it('pasa el tono como variable CSS', () => {
    crear({ tono: 'var(--ag-egeo)' });
    expect(enlace().style.getPropertyValue('--tono')).toBe('var(--ag-egeo)');
  });
});
