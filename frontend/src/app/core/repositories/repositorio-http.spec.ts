import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Injectable } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { API_URL } from '../api/api';
import { fallar, peticionPendiente, responder } from '../../../testing/http-prueba';
import { Parametros, RepositorioHttp } from './repositorio-http';

interface Item {
  id: number;
  nombre: string;
}

/** Repositorio mínimo que deja usar desde la prueba los métodos protegidos de la clase base. */
@Injectable()
class RepositorioDePrueba extends RepositorioHttp<Item> {
  leer<R>(ruta: string, parametros?: Parametros): Promise<R> {
    return this.get<R>(ruta, parametros);
  }
  enviar<R>(ruta: string, cuerpo: unknown): Promise<R> {
    return this.post<R>(ruta, cuerpo);
  }
  reemplazar<R>(ruta: string, cuerpo: unknown): Promise<R> {
    return this.put<R>(ruta, cuerpo);
  }
  borrar(ruta: string): Promise<unknown> {
    return this.delete(ruta);
  }
  llenar(items: Item[]): Item[] {
    return this.reemplazarTodos(items);
  }
  guardar(item: Item): Item {
    return this.guardarEnCache(item);
  }
  quitar(id: number): void {
    this.quitarDeCache(id);
  }
  quitarDonde(condicion: (item: Item) => boolean): void {
    this.quitarDeCacheDonde(condicion);
  }
}

const ITEMS = (): Item[] => [
  { id: 1, nombre: 'uno' },
  { id: 2, nombre: 'dos' },
  { id: 3, nombre: 'tres' },
];

function configurar(apiUrl?: string): { repo: RepositorioDePrueba; http: HttpTestingController } {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      RepositorioDePrueba,
      ...(apiUrl === undefined ? [] : [{ provide: API_URL, useValue: apiUrl }]),
    ],
  });
  return { repo: TestBed.inject(RepositorioDePrueba), http: TestBed.inject(HttpTestingController) };
}

describe('RepositorioHttp', () => {
  let repo: RepositorioDePrueba;
  let http: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => http.verify());

  describe('caché', () => {
    beforeEach(() => ({ repo, http } = configurar()));

    it('parte vacía y sin cargar', () => {
      expect(repo.todos()).toEqual([]);
      expect(repo.cargado()).toBeFalse();
      expect(repo.buscarPorId(1)).toBeUndefined();
    });

    it('reemplazarTodos deja la lista y marca la caché como cargada', () => {
      const items = ITEMS();
      expect(repo.llenar(items)).toBe(items);
      expect(repo.todos()).toEqual(ITEMS());
      expect(repo.cargado()).toBeTrue();
      expect(repo.buscarPorId(2)).toEqual({ id: 2, nombre: 'dos' });
    });

    it('guardarEnCache agrega un registro nuevo al final sin mutar el arreglo anterior', () => {
      repo.llenar(ITEMS());
      const antes = repo.todos();

      const nuevo = repo.guardar({ id: 4, nombre: 'cuatro' });

      expect(nuevo).toEqual({ id: 4, nombre: 'cuatro' });
      expect(repo.todos().map((i) => i.id)).toEqual([1, 2, 3, 4]);
      expect(repo.todos()).not.toBe(antes);
      expect(antes.length).toBe(3);
    });

    it('guardarEnCache reemplaza el registro con el mismo id y mantiene el orden', () => {
      repo.llenar(ITEMS());

      repo.guardar({ id: 2, nombre: 'dos editado' });

      expect(repo.todos()).toEqual([
        { id: 1, nombre: 'uno' },
        { id: 2, nombre: 'dos editado' },
        { id: 3, nombre: 'tres' },
      ]);
    });

    it('guardarEnCache no marca la caché como cargada', () => {
      repo.guardar({ id: 9, nombre: 'suelto' });
      expect(repo.todos().length).toBe(1);
      expect(repo.cargado()).toBeFalse();
    });

    it('quitarDeCache saca solo el id pedido y no falla si no existe', () => {
      repo.llenar(ITEMS());
      repo.quitar(2);
      repo.quitar(99);
      expect(repo.todos().map((i) => i.id)).toEqual([1, 3]);
    });

    it('quitarDeCacheDonde saca todos los que cumplen la condición', () => {
      repo.llenar(ITEMS());
      repo.quitarDonde((i) => i.nombre.endsWith('s'));
      expect(repo.todos().map((i) => i.id)).toEqual([1]);
    });

    it('vaciar olvida la lista y vuelve a "sin cargar"', () => {
      repo.llenar(ITEMS());
      repo.vaciar();
      expect(repo.todos()).toEqual([]);
      expect(repo.cargado()).toBeFalse();
    });
  });

  describe('HTTP', () => {
    beforeEach(() => ({ repo, http } = configurar()));

    it('get pide la ruta tal cual cuando no hay parámetros', async () => {
      const promesa = repo.leer('/api/items');
      const req = await peticionPendiente('GET', '/api/items');
      expect(req.request.params.keys()).toEqual([]);
      req.flush({ ok: true });
      expect(await promesa).toEqual({ ok: true });
    });

    it('get omite los parámetros null, undefined y vacíos, y conserva false y 0', async () => {
      const promesa = repo.leer('/api/items', {
        texto: 'hola mundo',
        usuarioId: 0,
        baneado: false,
        nulo: null,
        indefinido: undefined,
        vacio: '',
      });

      const req = await peticionPendiente('GET', '/api/items?texto=hola%20mundo&usuarioId=0&baneado=false');
      expect(req.request.params.keys()).toEqual(['texto', 'usuarioId', 'baneado']);
      req.flush([]);
      expect(await promesa).toEqual([]);
    });

    it('post envía el cuerpo y devuelve la respuesta', async () => {
      const promesa = repo.enviar('/api/items', { nombre: 'nuevo' });
      const req = await peticionPendiente('POST', '/api/items');
      expect(req.request.body).toEqual({ nombre: 'nuevo' });
      req.flush({ id: 4, nombre: 'nuevo' });
      expect(await promesa).toEqual({ id: 4, nombre: 'nuevo' });
    });

    it('put envía el cuerpo a la ruta del registro', async () => {
      const promesa = repo.reemplazar('/api/items/2', { nombre: 'otro' });
      const req = await peticionPendiente('PUT', '/api/items/2');
      expect(req.request.body).toEqual({ nombre: 'otro' });
      req.flush({ id: 2, nombre: 'otro' });
      expect(await promesa).toEqual({ id: 2, nombre: 'otro' });
    });

    it('delete llama a la ruta del registro', async () => {
      const promesa = repo.borrar('/api/items/2');
      const req = await peticionPendiente('DELETE', '/api/items/2');
      req.flush(null, { status: 204, statusText: 'No Content' });
      expect(await promesa).toBeNull();
    });

    it('si el backend responde con error, la promesa se rechaza con el HttpErrorResponse', async () => {
      repo.llenar(ITEMS());
      const promesa = repo.enviar('/api/items', { nombre: 'repetido' });

      fallar(await peticionPendiente('POST', '/api/items'), 409, 'Ya existe');

      await expectAsync(promesa).toBeRejectedWith(
        jasmine.objectContaining({ status: 409, error: jasmine.objectContaining({ mensaje: 'Ya existe' }) }),
      );
      await expectAsync(promesa).toBeRejectedWith(jasmine.any(HttpErrorResponse));
      expect(repo.todos()).toEqual(ITEMS());
    });
  });

  it('antepone API_URL a cada ruta cuando está configurada', async () => {
    ({ repo, http } = configurar('https://agora.test'));

    const lectura = repo.leer('/api/items', { pagina: 2 });
    expect(await responder(lectura, 'GET', 'https://agora.test/api/items?pagina=2', [])).toEqual([]);

    const creado = repo.enviar('/api/items', { nombre: 'x' });
    expect(await responder(creado, 'POST', 'https://agora.test/api/items', { id: 9, nombre: 'x' })).toEqual({
      id: 9,
      nombre: 'x',
    });

    const editado = repo.reemplazar('/api/items/9', { nombre: 'y' });
    expect(await responder(editado, 'PUT', 'https://agora.test/api/items/9', { id: 9, nombre: 'y' })).toEqual({
      id: 9,
      nombre: 'y',
    });

    const borrado = repo.borrar('/api/items/9');
    expect(await responder(borrado, 'DELETE', 'https://agora.test/api/items/9', null)).toBeNull();
  });
});
