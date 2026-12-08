import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthFacade } from '../../../core/facades/auth.facade';
import { ForoFacade } from '../../../core/facades/foro.facade';
import { Categoria, FiltrosTemas, ResumenTema } from '../../../core/models/foro.model';
import { CATEGORIAS_DTO, TEMAS_DTO } from '../../../../testing/datos-prueba';
import { Explorar } from './explorar';

describe('Explorar', () => {
  let fixture: ComponentFixture<Explorar>;
  let el: HTMLElement;

  const categorias: Categoria[] = CATEGORIAS_DTO().map((c) => ({ ...c, descripcion: c.descripcion ?? '', icono: 'tag' }));
  const FILTROS_INICIALES: FiltrosTemas = { texto: '', categoriaId: null, autor: '', estado: '', orden: 'recientes' };

  /** Búsqueda simplificada sobre los temas de prueba, suficiente para ver qué filtros llegan. */
  function buscar(f: FiltrosTemas): ResumenTema[] {
    return TEMAS_DTO()
      .filter((t) => !f.categoriaId || t.categoriaId === f.categoriaId)
      .filter((t) => !f.estado || t.estado === f.estado)
      .filter((t) => !f.autor || t.autor.includes(f.autor))
      .filter((t) => !f.texto || t.titulo.includes(f.texto))
      .map((tema) => ({ tema, categoria: categorias.find((c) => c.id === tema.categoriaId), comentarios: tema.cantidadComentarios }));
  }

  const foro = {
    listo: signal(true),
    categorias: signal(categorias),
    autores: signal(['camila.diaz', 'matias.soto', 'moderador']),
    buscarTemas: jasmine.createSpy('buscarTemas'),
  };
  const auth = { esModerador: signal(false), estaAutenticado: signal(false) };

  const contador = (): string => el.querySelector('section[aria-live] p')!.textContent!.trim();
  const tarjetas = (): string[] =>
    Array.from(el.querySelectorAll('app-tema-card .tema-card-titulo')).map((t) => t.textContent!.trim());
  const campo = <T extends HTMLElement>(id: string): T => el.querySelector<T>(`#${id}`)!;
  const botonLimpiar = (): HTMLButtonElement =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('aside button')).find((b) => b.textContent?.includes('Limpiar filtros'))!;

  /** Los filtros esperan 150 ms (debounceTime) antes de buscar. */
  async function esperarBusqueda(): Promise<void> {
    await new Promise((r) => setTimeout(r, 200));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function escribir(id: string, texto: string): void {
    const input = campo<HTMLInputElement>(id);
    input.value = texto;
    input.dispatchEvent(new Event('input'));
  }

  function elegir(id: string, indice: number): void {
    const select = campo<HTMLSelectElement>(id);
    select.selectedIndex = indice;
    select.dispatchEvent(new Event('change'));
  }

  function crear(parametros: { q?: string; categoria?: string } = {}): void {
    fixture = TestBed.createComponent(Explorar);
    for (const [nombre, valor] of Object.entries(parametros)) {
      fixture.componentRef.setInput(nombre, valor);
    }
    fixture.detectChanges();
    el = fixture.nativeElement;
  }

  beforeEach(() => {
    foro.listo.set(true);
    foro.buscarTemas.calls.reset();
    foro.buscarTemas.and.callFake(buscar);
    auth.esModerador.set(false);
    auth.estaAutenticado.set(false);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: ForoFacade, useValue: foro }, { provide: AuthFacade, useValue: auth }],
    });
  });

  it('busca con los filtros por defecto y muestra cuántos temas encontró', async () => {
    crear();
    await esperarBusqueda();

    expect(foro.buscarTemas).toHaveBeenCalledWith(FILTROS_INICIALES);
    expect(contador()).toBe('5 temas encontrados');
    expect(tarjetas().length).toBe(5);
    expect(botonLimpiar().disabled).toBeTrue();
  });

  it('muestra el spinner y oculta el contador mientras el foro no está listo', () => {
    foro.listo.set(false);
    crear();

    expect(el.querySelector('app-cargando')?.textContent?.trim()).toBe('Cargando temas...');
    expect(contador()).toBe('');
    expect(el.querySelector('app-tema-card')).toBeNull();
  });

  it('llena los filtros con el texto y la categoría de la URL', async () => {
    crear({ q: 'prueba 2', categoria: '2' });
    await esperarBusqueda();

    expect(foro.buscarTemas).toHaveBeenCalledWith({ ...FILTROS_INICIALES, texto: 'prueba 2', categoriaId: 2 });
    expect(campo<HTMLInputElement>('f-texto').value).toBe('prueba 2');
    expect(campo<HTMLSelectElement>('f-categoria').selectedOptions[0].textContent).toBe('Videojuegos');
    expect(contador()).toBe('1 tema encontrado');
    expect(botonLimpiar().disabled).toBeFalse();
  });

  it('ignora una categoría de la URL que no es un id válido', async () => {
    crear({ categoria: 'abc' });
    await esperarBusqueda();
    expect(foro.buscarTemas).toHaveBeenCalledWith(FILTROS_INICIALES);

    fixture.componentRef.setInput('categoria', '0');
    fixture.componentRef.setInput('q', undefined);
    fixture.detectChanges();
    await esperarBusqueda();
    expect(foro.buscarTemas.calls.mostRecent().args[0]).toEqual(FILTROS_INICIALES);
  });

  it('vuelve a buscar si cambia la búsqueda de la URL con la página abierta', async () => {
    crear();
    await esperarBusqueda();

    fixture.componentRef.setInput('q', 'prueba 4');
    fixture.detectChanges();
    await esperarBusqueda();

    expect(campo<HTMLInputElement>('f-texto').value).toBe('prueba 4');
    expect(tarjetas()).toEqual(['Tema de prueba 4']);
  });

  it('filtra por autor mientras la persona escribe', async () => {
    crear();
    await esperarBusqueda();

    escribir('f-autor', 'matias');
    await esperarBusqueda();

    expect(foro.buscarTemas.calls.mostRecent().args[0]).toEqual({ ...FILTROS_INICIALES, autor: 'matias' });
    expect(tarjetas()).toEqual(['Tema de prueba 2', 'Tema de prueba 4']);
    expect(botonLimpiar().disabled).toBeFalse();
  });

  it('no busca si el texto supera los 100 caracteres y muestra el error', async () => {
    crear();
    await esperarBusqueda();
    foro.buscarTemas.calls.reset();

    escribir('f-texto', 'x'.repeat(101));
    await esperarBusqueda();

    expect(foro.buscarTemas).not.toHaveBeenCalled();
    expect(campo('f-texto').classList).toContain('is-invalid');
    expect(el.querySelector('app-campo-error')?.textContent?.trim()).toBe('No puede superar los 100 caracteres.');
    expect(contador()).toBe('0 temas encontrados');
  });

  it('sin resultados muestra el estado vacío y "Ver todos los temas" limpia los filtros', async () => {
    crear();
    await esperarBusqueda();

    escribir('f-texto', 'no existe');
    await esperarBusqueda();
    expect(el.querySelector('app-estado-vacio h3')?.textContent).toBe('No encontramos temas');

    el.querySelector<HTMLButtonElement>('app-estado-vacio button')!.click();
    await esperarBusqueda();

    expect(campo<HTMLInputElement>('f-texto').value).toBe('');
    expect(tarjetas().length).toBe(5);
  });

  it('"Limpiar filtros" quita el estado elegido; el orden no cuenta como filtro', async () => {
    crear();
    await esperarBusqueda();

    elegir('f-orden', 1);
    await esperarBusqueda();
    expect(foro.buscarTemas.calls.mostRecent().args[0]).toEqual({ ...FILTROS_INICIALES, orden: 'populares' });
    expect(botonLimpiar().disabled).toBeTrue();

    elegir('f-estado', 2);
    await esperarBusqueda();
    expect(tarjetas()).toEqual(['Tema de prueba 3']);
    expect(botonLimpiar().disabled).toBeFalse();

    botonLimpiar().click();
    await esperarBusqueda();
    expect(foro.buscarTemas.calls.mostRecent().args[0]).toEqual(FILTROS_INICIALES);
    expect(botonLimpiar().disabled).toBeTrue();
  });

  it('ofrece las categorías y los autores conocidos como opciones', () => {
    crear();

    const opciones = Array.from(campo<HTMLSelectElement>('f-categoria').options).map((o) => o.textContent);
    expect(opciones).toEqual(['Todas', ...categorias.map((c) => c.nombre)]);
    const autores = Array.from(el.querySelectorAll('#lista-autores option')).map((o) => o.getAttribute('value'));
    expect(autores).toEqual(['camila.diaz', 'matias.soto', 'moderador']);
  });

  it('a un usuario común no le ofrece el estado Baneado ni publicar sin sesión', () => {
    crear();

    const estados = Array.from(campo<HTMLSelectElement>('f-estado').options).map((o) => o.value);
    expect(estados).toEqual(['', 'ABIERTO', 'CERRADO']);
    expect(el.querySelector('a[href="/temas/nuevo"]')).toBeNull();
  });

  it('al equipo de moderación le ofrece filtrar los temas baneados', () => {
    auth.esModerador.set(true);
    auth.estaAutenticado.set(true);
    crear();

    const estados = Array.from(campo<HTMLSelectElement>('f-estado').options).map((o) => o.value);
    expect(estados).toContain('BANEADO');
    expect(el.querySelector('a[href="/temas/nuevo"]')?.textContent).toContain('Publicar tema');
  });
});
