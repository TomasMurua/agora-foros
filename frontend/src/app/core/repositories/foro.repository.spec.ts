import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { CATEGORIAS_DTO, TEMAS_DTO, comentarioDto, temaDto } from '../../../testing/datos-prueba';
import { fallar, hal, peticionPendiente, responder } from '../../../testing/http-prueba';
import {
  CategoriaRepository,
  ComentarioRepository,
  ICONO_POR_DEFECTO,
  TemaRepository,
  iconoDeCategoria,
} from './foro.repository';

const SIN_CONTENIDO = { status: 204, statusText: 'No Content' };

describe('Repositorios de ms-foro', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  describe('iconoDeCategoria', () => {
    it('elige el ícono según una palabra del nombre, sin importar tildes ni mayúsculas', () => {
      expect(iconoDeCategoria('Tecnología y Programación')).toBe('cpu');
      expect(iconoDeCategoria('Programación')).toBe('cpu');
      expect(iconoDeCategoria('VIDEOJUEGOS')).toBe('controller');
      expect(iconoDeCategoria('Juegos de mesa')).toBe('controller');
      expect(iconoDeCategoria('Cine y Series')).toBe('film');
      expect(iconoDeCategoria('Series')).toBe('film');
      expect(iconoDeCategoria('Deportes')).toBe('trophy');
      expect(iconoDeCategoria('Música')).toBe('music-note-beamed');
      expect(iconoDeCategoria('Libros')).toBe('book');
      expect(iconoDeCategoria('Club de lectura')).toBe('book');
      expect(iconoDeCategoria('Fotografía')).toBe('camera');
      expect(iconoDeCategoria('Cocina')).toBe('cup-hot');
      expect(iconoDeCategoria('Viajes')).toBe('globe-americas');
    });

    it('usa el ícono por defecto si ninguna palabra coincide', () => {
      expect(iconoDeCategoria('Off-topic')).toBe(ICONO_POR_DEFECTO);
      expect(iconoDeCategoria('')).toBe(ICONO_POR_DEFECTO);
    });
  });

  describe('CategoriaRepository', () => {
    let repo: CategoriaRepository;
    const cargarCategorias = () =>
      responder(repo.cargar(), 'GET', '/api/categorias', hal('categorias', CATEGORIAS_DTO()));

    beforeEach(() => (repo = TestBed.inject(CategoriaRepository)));

    it('cargar agrega el ícono y cambia la descripción null por texto vacío', async () => {
      const categorias = await cargarCategorias();

      expect(categorias.length).toBe(5);
      expect(categorias[0]).toEqual({ ...CATEGORIAS_DTO()[0], descripcion: 'Lenguajes y herramientas', icono: 'cpu' });
      expect(categorias[2].descripcion).toBe('');
      expect(categorias[2].icono).toBe('film');
      expect(repo.todos()).toEqual(categorias);
      expect(repo.cargado()).toBeTrue();
    });

    it('cargar entiende la colección vacía', async () => {
      expect(await responder(repo.cargar(), 'GET', '/api/categorias', {})).toEqual([]);
      expect(repo.cargado()).toBeTrue();
    });

    it('buscarPorNombre compara sin mayúsculas ni espacios de más', async () => {
      await cargarCategorias();
      expect(repo.buscarPorNombre('  videojuegos ')?.id).toBe(2);
      expect(repo.buscarPorNombre('Política')).toBeUndefined();
    });

    it('crear envía POST /api/categorias y agrega la categoría con su ícono', async () => {
      await cargarCategorias();
      const datos = { nombre: 'Cocina', descripcion: 'Recetas' };
      const promesa = repo.crear(datos);

      const req = await peticionPendiente('POST', '/api/categorias');
      expect(req.request.body).toEqual(datos);
      req.flush({ id: 6, ...datos, cantidadTemas: 0, fechaCreacion: '2026-12-07T10:00:00' });

      const categoria = await promesa;
      expect(categoria.icono).toBe('cup-hot');
      expect(repo.buscarPorId(6)).toEqual(categoria);
      expect(repo.todos().length).toBe(6);
    });

    it('actualizar envía PUT /api/categorias/{id} y reemplaza la categoría en la caché', async () => {
      await cargarCategorias();
      const datos = { nombre: 'Deportes y eSports', descripcion: 'Todo deporte' };
      const promesa = repo.actualizar(4, datos);

      const req = await peticionPendiente('PUT', '/api/categorias/4');
      expect(req.request.body).toEqual(datos);
      req.flush({ ...CATEGORIAS_DTO()[3], ...datos });

      await promesa;
      expect(repo.buscarPorId(4)?.nombre).toBe('Deportes y eSports');
      expect(repo.todos().length).toBe(5);
    });

    it('eliminar envía DELETE /api/categorias/{id} y la saca de la caché', async () => {
      await cargarCategorias();
      await responder(repo.eliminar(5), 'DELETE', '/api/categorias/5', null, SIN_CONTENIDO);
      expect(repo.buscarPorId(5)).toBeUndefined();
    });

    it('si crear falla, la promesa se rechaza y la caché no cambia', async () => {
      await cargarCategorias();
      const antes = repo.todos();
      const promesa = repo.crear({ nombre: 'Videojuegos', descripcion: '' });
      fallar(await peticionPendiente('POST', '/api/categorias'), 409, 'Ya existe una categoría con ese nombre');

      await expectAsync(promesa).toBeRejectedWith(jasmine.any(HttpErrorResponse));
      expect(repo.todos()).toBe(antes);
    });

    it('si eliminar falla, la categoría sigue en la caché', async () => {
      await cargarCategorias();
      const promesa = repo.eliminar(1);
      fallar(await peticionPendiente('DELETE', '/api/categorias/1'), 409, 'La categoría tiene temas');

      await expectAsync(promesa).toBeRejected();
      expect(repo.buscarPorId(1)).toBeDefined();
    });
  });

  describe('TemaRepository', () => {
    let repo: TemaRepository;
    const cargarTemas = () => responder(repo.cargar(), 'GET', '/api/temas', hal('temas', TEMAS_DTO()));

    beforeEach(() => (repo = TestBed.inject(TemaRepository)));

    it('cargar pide GET /api/temas y guarda la lista', async () => {
      const temas = await cargarTemas();
      expect(temas).toEqual(TEMAS_DTO());
      expect(repo.todos()).toEqual(TEMAS_DTO());
      expect(repo.cargado()).toBeTrue();
    });

    it('si cargar falla, la caché queda sin cargar', async () => {
      const promesa = repo.cargar();
      fallar(await peticionPendiente('GET', '/api/temas'), 503, 'Servicio no disponible');

      await expectAsync(promesa).toBeRejectedWith(jasmine.any(HttpErrorResponse));
      expect(repo.cargado()).toBeFalse();
    });

    it('obtener manda sumarVisita en la consulta y actualiza el tema en la caché', async () => {
      await cargarTemas();
      const tema = await responder(
        repo.obtener(2, true),
        'GET',
        '/api/temas/2?sumarVisita=true',
        temaDto(2, { vistas: 51 }),
      );

      expect(tema.vistas).toBe(51);
      expect(repo.buscarPorId(2)?.vistas).toBe(51);
      expect(repo.todos().length).toBe(5);
    });

    it('obtener sin sumar visita también manda el parámetro (false no se omite)', async () => {
      const tema = await responder(repo.obtener(7, false), 'GET', '/api/temas/7?sumarVisita=false', temaDto(7));
      expect(repo.todos()).toEqual([tema]);
    });

    it('porCategoria y porUsuario filtran la caché', async () => {
      await cargarTemas();
      expect(repo.porCategoria(2).map((t) => t.id)).toEqual([2, 4]);
      expect(repo.porUsuario(3).map((t) => t.id)).toEqual([1, 3]);
      expect(repo.porCategoria(99)).toEqual([]);
    });

    it('crear envía POST /api/temas y agrega el tema', async () => {
      await cargarTemas();
      const datos = { categoriaId: 1, titulo: 'Nuevo tema', contenido: 'Un contenido con más de veinte caracteres.' };
      const promesa = repo.crear(datos);

      const req = await peticionPendiente('POST', '/api/temas');
      expect(req.request.body).toEqual(datos);
      req.flush(temaDto(8, datos));

      expect((await promesa).id).toBe(8);
      expect(repo.todos().length).toBe(6);
    });

    it('actualizar envía PUT /api/temas/{id} solo con los cambios', async () => {
      await cargarTemas();
      const promesa = repo.actualizar(1, { estado: 'CERRADO' });

      const req = await peticionPendiente('PUT', '/api/temas/1');
      expect(req.request.body).toEqual({ estado: 'CERRADO' });
      req.flush(temaDto(1, { estado: 'CERRADO' }));

      await promesa;
      expect(repo.buscarPorId(1)?.estado).toBe('CERRADO');
    });

    it('si actualizar falla, el tema queda como estaba', async () => {
      await cargarTemas();
      const promesa = repo.actualizar(1, { titulo: 'x' });
      fallar(await peticionPendiente('PUT', '/api/temas/1'), 400, 'El título es muy corto');

      await expectAsync(promesa).toBeRejected();
      expect(repo.buscarPorId(1)).toEqual(temaDto(1));
    });

    it('eliminar envía DELETE /api/temas/{id} y lo saca de la caché', async () => {
      await cargarTemas();
      await responder(repo.eliminar(3), 'DELETE', '/api/temas/3', null, SIN_CONTENIDO);
      expect(repo.todos().map((t) => t.id)).toEqual([1, 2, 4, 5]);
    });

    it('olvidar saca un tema de la caché sin llamar al backend', async () => {
      await cargarTemas();

      repo.olvidar(4);
      repo.olvidar(99);

      expect(repo.todos().map((t) => t.id)).toEqual([1, 2, 3, 5]);
      expect(repo.cargado()).toBeTrue();
    });

    it('marcarEstado cambia el estado en la caché sin llamar al backend', async () => {
      await cargarTemas();
      const antes = repo.buscarPorId(2)!;

      repo.marcarEstado(2, 'BANEADO');

      expect(repo.buscarPorId(2)).toEqual({ ...antes, estado: 'BANEADO' });
      expect(antes.estado).toBe('ABIERTO');
    });

    it('marcarEstado no hace nada si el tema no está en la caché', () => {
      repo.marcarEstado(99, 'BANEADO');
      expect(repo.todos()).toEqual([]);
    });
  });

  describe('ComentarioRepository', () => {
    let repo: ComentarioRepository;

    beforeEach(() => (repo = TestBed.inject(ComentarioRepository)));

    /** Deja en caché dos comentarios del tema 1 y uno del tema 2. */
    async function llenarCache(): Promise<void> {
      await responder(
        repo.cargar(),
        'GET',
        '/api/comentarios',
        hal('comentarios', [comentarioDto(1, 1), comentarioDto(2, 1), comentarioDto(3, 2)]),
      );
    }

    it('cargar pide la lista general y la deja en la caché', async () => {
      await llenarCache();
      expect(repo.todos().map((c) => c.id)).toEqual([1, 2, 3]);
      expect(repo.cargado()).toBeTrue();
    });

    it('listar arma la consulta con los filtros y no toca la caché', async () => {
      const lista = await responder(
        repo.listar({ usuarioId: 4, baneado: false }),
        'GET',
        '/api/comentarios?usuarioId=4&baneado=false',
        hal('comentarios', [comentarioDto(1, 1)]),
      );

      expect(lista.length).toBe(1);
      expect(repo.todos()).toEqual([]);
      expect(repo.cargado()).toBeFalse();
    });

    it('listar omite los filtros sin valor', async () => {
      const lista = await responder(
        repo.listar({ usuarioId: undefined, baneado: true }),
        'GET',
        '/api/comentarios?baneado=true',
        {},
      );
      expect(lista).toEqual([]);
    });

    it('cargarDeTema reemplaza solo los comentarios de ese tema', async () => {
      await llenarCache();
      const nuevos = [comentarioDto(2, 1, { contenido: 'Editado' }), comentarioDto(4, 1)];

      const resultado = await responder(
        repo.cargarDeTema(1),
        'GET',
        '/api/temas/1/comentarios',
        hal('comentarios', nuevos),
      );

      expect(resultado).toEqual(nuevos);
      expect(repo.porTema(1)).toEqual(nuevos);
      expect(repo.porTema(2).map((c) => c.id)).toEqual([3]);
    });

    it('cargarDeTema deja el tema sin comentarios si el backend no devuelve ninguno', async () => {
      await llenarCache();
      await responder(repo.cargarDeTema(1), 'GET', '/api/temas/1/comentarios', {});
      expect(repo.porTema(1)).toEqual([]);
      expect(repo.todos().length).toBe(1);
    });

    it('si cargarDeTema falla, los comentarios que había se mantienen', async () => {
      await llenarCache();
      const promesa = repo.cargarDeTema(1);
      fallar(await peticionPendiente('GET', '/api/temas/1/comentarios'), 404, 'Tema no encontrado');

      await expectAsync(promesa).toBeRejectedWith(jasmine.objectContaining({ status: 404 }));
      expect(repo.porTema(1).length).toBe(2);
    });

    it('crear envía POST /api/temas/{id}/comentarios con el contenido', async () => {
      const promesa = repo.crear(2, 'Muy de acuerdo');

      const req = await peticionPendiente('POST', '/api/temas/2/comentarios');
      expect(req.request.body).toEqual({ contenido: 'Muy de acuerdo' });
      req.flush(comentarioDto(9, 2, { contenido: 'Muy de acuerdo' }));

      expect((await promesa).id).toBe(9);
      expect(repo.porTema(2).map((c) => c.id)).toEqual([9]);
    });

    it('actualizar envía PUT /api/comentarios/{id} y reemplaza el comentario', async () => {
      await llenarCache();
      const promesa = repo.actualizar(2, 'Texto corregido');

      const req = await peticionPendiente('PUT', '/api/comentarios/2');
      expect(req.request.body).toEqual({ contenido: 'Texto corregido' });
      req.flush(comentarioDto(2, 1, { contenido: 'Texto corregido' }));

      await promesa;
      expect(repo.buscarPorId(2)?.contenido).toBe('Texto corregido');
      expect(repo.todos().length).toBe(3);
    });

    it('eliminar envía DELETE /api/comentarios/{id} y lo saca de la caché', async () => {
      await llenarCache();
      await responder(repo.eliminar(1), 'DELETE', '/api/comentarios/1', null, SIN_CONTENIDO);
      expect(repo.todos().map((c) => c.id)).toEqual([2, 3]);
    });

    it('si eliminar falla, el comentario sigue en la caché', async () => {
      await llenarCache();
      const promesa = repo.eliminar(1);
      fallar(await peticionPendiente('DELETE', '/api/comentarios/1'), 403, 'No puedes eliminar este comentario');

      await expectAsync(promesa).toBeRejected();
      expect(repo.buscarPorId(1)).toBeDefined();
    });

    it('quitarDeTema saca de la caché los comentarios de un tema', async () => {
      await llenarCache();
      repo.quitarDeTema(1);
      expect(repo.todos().map((c) => c.id)).toEqual([3]);
    });

    it('marcarBaneo cambia la marca en la caché y no hace nada si el comentario no está', async () => {
      await llenarCache();

      repo.marcarBaneo(3, true);
      repo.marcarBaneo(99, true);

      expect(repo.buscarPorId(3)?.baneado).toBeTrue();
      expect(repo.todos().filter((c) => c.baneado).length).toBe(1);
      expect(repo.todos().length).toBe(3);
    });
  });
});
