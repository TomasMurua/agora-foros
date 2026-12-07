import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Comentario, FiltrosTemas, Tema } from '../models/foro.model';
import { ComentarioRepository } from '../repositories/foro.repository';
import {
  CATEGORIAS_DTO,
  TEMAS_DTO,
  TEMA_BANEADO_DTO,
  comentarioDto,
  temaDto,
} from '../../../testing/datos-prueba';
import { errorApi, esperar, fallar, hal, iniciarSesionComo, responder } from '../../../testing/http-prueba';
import { ForoFacade } from './foro.facade';

describe('ForoFacade', () => {
  let foro: ForoFacade;
  let http: HttpTestingController;

  /** Espera a que la fachada haga la siguiente petición y la devuelve sin responderla. */
  async function siguiente(metodo: string, url: string): Promise<TestRequest> {
    await esperar();
    return http.expectOne((r) => r.method === metodo && r.urlWithParams === url, `${metodo} ${url}`);
  }

  /** Llena las cachés de categorías y temas con recargar(), como al abrir la aplicación. */
  async function sembrar(temas: Tema[] = TEMAS_DTO(), categorias: object[] = CATEGORIAS_DTO()) {
    const promesa = foro.recargar();
    (await siguiente('GET', '/api/categorias')).flush(hal('categorias', categorias));
    (await siguiente('GET', '/api/temas')).flush(hal('temas', temas));
    return promesa;
  }

  /** Deja en caché los comentarios de un tema. */
  async function sembrarComentarios(temaId: number, comentarios: Comentario[]) {
    const repo = TestBed.inject(ComentarioRepository);
    await responder(repo.cargarDeTema(temaId), 'GET', `/api/temas/${temaId}/comentarios`, hal('comentarios', comentarios));
  }

  const ids = (lista: { tema: Tema }[]) => lista.map((r) => r.tema.id);

  const filtros = (cambios: Partial<FiltrosTemas> = {}): FiltrosTemas => ({
    texto: '',
    categoriaId: null,
    autor: '',
    estado: '',
    orden: 'recientes',
    ...cambios,
  });

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    foro = TestBed.inject(ForoFacade);
  });

  afterEach(() => http.verify());

  describe('recargar', () => {
    it('pide categorías y temas y queda lista', async () => {
      expect(foro.listo()).toBeFalse();
      const r = await sembrar();

      expect(r).toEqual({ ok: true, mensaje: 'Datos del foro actualizados.', dato: undefined });
      expect(foro.listo()).toBeTrue();
      expect(foro.temaPorId(1)?.titulo).toBe('Tema de prueba 1');
    });

    it('ordena las categorías por id y les pone ícono y descripción', async () => {
      await sembrar(TEMAS_DTO(), [...CATEGORIAS_DTO()].reverse());
      const categorias = foro.categorias();

      expect(categorias.map((c) => c.id)).toEqual([1, 2, 3, 4, 5]);
      expect(categorias[0].icono).toBe('cpu');
      expect(categorias[1].icono).toBe('controller');
      expect(categorias[2].descripcion).toBe('');
    });

    it('vacía los comentarios que había en caché', async () => {
      await sembrar();
      await sembrarComentarios(1, [comentarioDto(1, 1)]);
      expect(foro.comentariosDeTema(1).length).toBe(1);

      await sembrar();
      expect(foro.comentariosDeTema(1)).toEqual([]);
    });

    it('con vaciarComentarios=false conserva los comentarios (botón Reintentar)', async () => {
      await sembrar();
      await sembrarComentarios(1, [comentarioDto(1, 1)]);

      const promesa = foro.recargar(false);
      (await siguiente('GET', '/api/categorias')).flush(hal('categorias', CATEGORIAS_DTO()));
      (await siguiente('GET', '/api/temas')).flush(hal('temas', TEMAS_DTO()));
      expect((await promesa).ok).toBeTrue();
      expect(foro.comentariosDeTema(1).length).toBe(1);
    });

    it('devuelve el error si falla alguna de las dos listas y lo deja en errorCarga', async () => {
      expect(foro.errorCarga()).toBeNull();
      const promesa = foro.recargar();
      fallar(await siguiente('GET', '/api/categorias'), 500, 'Error interno');
      (await siguiente('GET', '/api/temas')).flush(hal('temas', TEMAS_DTO()));

      expect(await promesa).toEqual({ ok: false, mensaje: 'Error interno.' });
      expect(foro.errorCarga()).toBe('Error interno.');
      expect(foro.listo()).toBeFalse();
    });

    it('errorCarga vuelve a null al reintentar y queda así si la carga sale bien', async () => {
      const fallida = foro.recargar();
      (await siguiente('GET', '/api/categorias')).flush(hal('categorias', CATEGORIAS_DTO()));
      (await siguiente('GET', '/api/temas')).error(new ProgressEvent('error'));
      await fallida;
      expect(foro.errorCarga()).toContain('No hay conexión');

      const reintento = foro.recargar();
      expect(foro.errorCarga()).toBeNull();
      (await siguiente('GET', '/api/categorias')).flush(hal('categorias', CATEGORIAS_DTO()));
      (await siguiente('GET', '/api/temas')).flush(hal('temas', TEMAS_DTO()));

      expect((await reintento).ok).toBeTrue();
      expect(foro.errorCarga()).toBeNull();
      expect(foro.listo()).toBeTrue();
    });

    it('acepta colecciones vacías (sin _embedded)', async () => {
      await sembrar([], []);
      expect(foro.listo()).toBeTrue();
      expect(foro.categorias()).toEqual([]);
      expect(foro.temasVisibles()).toEqual([]);
    });
  });

  describe('listas calculadas', () => {
    const CON_BANEADO = () => [...TEMAS_DTO(), TEMA_BANEADO_DTO()];

    it('temasVisibles oculta los baneados a visitantes y usuarios', async () => {
      await sembrar(CON_BANEADO());
      expect(foro.temasVisibles().map((t) => t.id)).toEqual([1, 2, 3, 4, 5]);

      iniciarSesionComo('USUARIO');
      expect(foro.temasVisibles().some((t) => t.estado === 'BANEADO')).toBeFalse();
    });

    it('temasVisibles muestra los baneados a MODERADOR y ADMIN', async () => {
      await sembrar(CON_BANEADO());
      iniciarSesionComo('MODERADOR');
      expect(foro.temasVisibles().length).toBe(6);

      iniciarSesionComo('ADMIN');
      expect(foro.temasVisibles().map((t) => t.id)).toContain(7);
    });

    it('temasPopulares trae los 4 con más vistas, sin baneados aunque modere', async () => {
      await sembrar(CON_BANEADO());
      iniciarSesionComo('MODERADOR');
      const populares = foro.temasPopulares();

      expect(ids(populares)).toEqual([2, 5, 4, 3]);
      expect(populares[0].categoria?.nombre).toBe('Videojuegos');
      expect(populares[0].comentarios).toBe(1);
    });

    it('temasRecientes trae los 5 más nuevos, sin baneados', async () => {
      await sembrar([...CON_BANEADO(), temaDto(6)]);
      iniciarSesionComo('ADMIN');
      expect(ids(foro.temasRecientes())).toEqual([6, 5, 4, 3, 2]);
    });

    it('estadisticas cuenta temas publicados, sus comentarios y las categorías', async () => {
      await sembrar(CON_BANEADO());
      iniciarSesionComo('MODERADOR');
      expect(foro.estadisticas()).toEqual({ temas: 5, comentarios: 5, categorias: 5 });
    });

    it('autores lista cada autor una vez y en orden alfabético', async () => {
      await sembrar(CON_BANEADO());
      expect(foro.autores()).toEqual(['camila.diaz', 'matias.soto', 'moderador']);
    });

    it('misTemas queda vacío sin sesión', async () => {
      await sembrar();
      expect(foro.misTemas()).toEqual([]);
    });

    it('misTemas trae los temas propios, los más nuevos primero, incluidos los baneados', async () => {
      await sembrar(CON_BANEADO());
      iniciarSesionComo('camila');
      expect(ids(foro.misTemas())).toEqual([3, 1]);

      iniciarSesionComo('matias');
      expect(ids(foro.misTemas())).toEqual([7, 4, 2]);
    });
  });

  describe('consultas', () => {
    beforeEach(async () => {
      await sembrar([...TEMAS_DTO(), TEMA_BANEADO_DTO()]);
    });

    it('categoriaPorId encuentra la categoría o devuelve undefined', () => {
      expect(foro.categoriaPorId(2)?.nombre).toBe('Videojuegos');
      expect(foro.categoriaPorId(99)).toBeUndefined();
    });

    it('temasEnCategoria no cuenta los baneados, ni siquiera para moderadores', () => {
      expect(foro.temasEnCategoria(1)).toBe(2);
      iniciarSesionComo('MODERADOR');
      expect(foro.temasEnCategoria(1)).toBe(2);
      expect(foro.temasEnCategoria(4)).toBe(0);
    });

    it('temaPorId devuelve el tema aunque esté baneado', () => {
      expect(foro.temaPorId(7)?.estado).toBe('BANEADO');
      expect(foro.temaPorId(99)).toBeUndefined();
    });

    it('puedeVerTema: un baneado solo lo ven moderadores', () => {
      const baneado = foro.temaPorId(7)!;
      expect(foro.puedeVerTema(foro.temaPorId(1)!)).toBeTrue();
      expect(foro.puedeVerTema(baneado)).toBeFalse();
      iniciarSesionComo('USUARIO');
      expect(foro.puedeVerTema(baneado)).toBeFalse();
      iniciarSesionComo('MODERADOR');
      expect(foro.puedeVerTema(baneado)).toBeTrue();
    });

    it('resumenDe deja la categoría en undefined si no existe', () => {
      const resumen = foro.resumenDe(temaDto(9, { categoriaId: 99, cantidadComentarios: 3 }));
      expect(resumen.categoria).toBeUndefined();
      expect(resumen.comentarios).toBe(3);
    });

    it('temasDeCategoria ordena por fecha e incluye baneados solo si modera', () => {
      expect(ids(foro.temasDeCategoria(2))).toEqual([4, 2]);
      expect(ids(foro.temasDeCategoria(1))).toEqual([3, 1]);
      iniciarSesionComo('ADMIN');
      expect(ids(foro.temasDeCategoria(1))).toEqual([7, 3, 1]);
    });

    it('comentariosDeTema los ordena por fecha de publicación', async () => {
      await sembrarComentarios(1, [
        comentarioDto(3, 1, { fechaCreacion: '2026-11-01T15:00:00' }),
        comentarioDto(1, 1, { fechaCreacion: '2026-11-01T13:00:00' }),
        comentarioDto(2, 1, { fechaCreacion: '2026-11-01T14:00:00', baneado: true }),
      ]);
      expect(foro.comentariosDeTema(1).map((c) => c.id)).toEqual([1, 2, 3]);
      expect(foro.comentariosDeTema(2)).toEqual([]);
    });
  });

  describe('buscarTemas', () => {
    beforeEach(async () => {
      await sembrar([
        temaDto(1, { titulo: 'Programación funcional en Java', vistas: 5, cantidadComentarios: 4 }),
        temaDto(2, { categoriaId: 2, categoria: 'Videojuegos', usuarioId: 4, autor: 'matias.soto', vistas: 90, cantidadComentarios: 0 }),
        temaDto(3, { estado: 'CERRADO', contenido: 'Busco recomendaciones de PROGRAMACIÓN reactiva para principiantes.', vistas: 40, cantidadComentarios: 2 }),
        temaDto(4, { categoriaId: 2, categoria: 'Videojuegos', usuarioId: 4, autor: 'matias.soto', vistas: 10, cantidadComentarios: 7 }),
        TEMA_BANEADO_DTO(),
      ]);
    });

    it('sin filtros devuelve los visibles, los más recientes primero', () => {
      expect(ids(foro.buscarTemas(filtros()))).toEqual([4, 3, 2, 1]);
    });

    it('filtra por categoría, también si llega como texto desde el select', () => {
      expect(ids(foro.buscarTemas(filtros({ categoriaId: 2 })))).toEqual([4, 2]);
      expect(ids(foro.buscarTemas(filtros({ categoriaId: '1' as unknown as number })))).toEqual([3, 1]);
    });

    it('filtra por estado', () => {
      expect(ids(foro.buscarTemas(filtros({ estado: 'CERRADO' })))).toEqual([3]);
      expect(ids(foro.buscarTemas(filtros({ estado: 'BANEADO' })))).toEqual([]);
    });

    it('filtra por autor sin importar tildes ni mayúsculas', () => {
      expect(ids(foro.buscarTemas(filtros({ autor: ' MATÍAS ' })))).toEqual([4, 2]);
    });

    it('busca el texto en el título y en el contenido, sin importar tildes', () => {
      expect(ids(foro.buscarTemas(filtros({ texto: 'programacion' })))).toEqual([3, 1]);
      expect(ids(foro.buscarTemas(filtros({ texto: 'no aparece en ninguno' })))).toEqual([]);
    });

    it('combina varios filtros', () => {
      const r = foro.buscarTemas(filtros({ texto: 'programación', categoriaId: 1, estado: 'ABIERTO', autor: 'camila' }));
      expect(ids(r)).toEqual([1]);
      expect(r[0].categoria?.nombre).toBe('Tecnología y Programación');
    });

    it('ordena por vistas o por comentarios', () => {
      expect(ids(foro.buscarTemas(filtros({ orden: 'populares' })))).toEqual([2, 3, 4, 1]);
      expect(ids(foro.buscarTemas(filtros({ orden: 'comentados' })))).toEqual([4, 1, 3, 2]);
    });

    it('un moderador también encuentra los baneados', () => {
      iniciarSesionComo('MODERADOR');
      expect(ids(foro.buscarTemas(filtros({ estado: 'BANEADO' })))).toEqual([7]);
    });

    it('tolera filtros sin texto ni autor', () => {
      const incompletos = { ...filtros(), texto: undefined, autor: undefined } as unknown as FiltrosTemas;
      expect(foro.buscarTemas(incompletos).length).toBe(4);
    });
  });

  describe('permisos', () => {
    const abierto = temaDto(1);
    const ajeno = temaDto(2, { usuarioId: 4, autor: 'matias.soto' });
    const cerrado = temaDto(3, { estado: 'CERRADO' });
    const baneado = temaDto(7, { estado: 'BANEADO' });
    const comentarioPropio = comentarioDto(1, 1, { usuarioId: 3, autor: 'camila.diaz' });
    const comentarioAjeno = comentarioDto(2, 1);
    const comentarioBaneado = comentarioDto(3, 1, { usuarioId: 3, autor: 'camila.diaz', baneado: true });

    it('sin sesión no se puede hacer nada', () => {
      expect(foro.esAutor(abierto)).toBeFalse();
      expect(foro.puedeEditarTema(abierto)).toBeFalse();
      expect(foro.puedeCambiarEstado(abierto)).toBeFalse();
      expect(foro.puedeEliminarTema(abierto)).toBeFalse();
      expect(foro.puedeComentar(abierto)).toBeFalse();
      expect(foro.puedeEditarComentario(comentarioPropio)).toBeFalse();
      expect(foro.puedeEliminarComentario(comentarioPropio)).toBeFalse();
    });

    it('el autor edita, cierra y elimina su tema mientras no esté baneado', () => {
      iniciarSesionComo('camila');
      expect(foro.esAutor(abierto)).toBeTrue();
      expect(foro.puedeEditarTema(abierto)).toBeTrue();
      expect(foro.puedeCambiarEstado(cerrado)).toBeTrue();
      expect(foro.puedeEliminarTema(abierto)).toBeTrue();
      expect(foro.puedeEditarTema(baneado)).toBeFalse();
      expect(foro.puedeCambiarEstado(baneado)).toBeFalse();
      expect(foro.puedeEliminarTema(baneado)).toBeTrue();
    });

    it('un usuario no toca los temas ajenos', () => {
      iniciarSesionComo('camila');
      expect(foro.esAutor(ajeno)).toBeFalse();
      expect(foro.puedeEditarTema(ajeno)).toBeFalse();
      expect(foro.puedeCambiarEstado(ajeno)).toBeFalse();
      expect(foro.puedeEliminarTema(ajeno)).toBeFalse();
    });

    it('un moderador cierra y elimina temas ajenos, pero no los edita ni cambia el estado de un baneado', () => {
      iniciarSesionComo('MODERADOR');
      expect(foro.puedeEditarTema(ajeno)).toBeFalse();
      expect(foro.puedeCambiarEstado(ajeno)).toBeTrue();
      expect(foro.puedeEliminarTema(ajeno)).toBeTrue();
      expect(foro.puedeCambiarEstado(baneado)).toBeFalse();
      expect(foro.puedeEliminarTema(baneado)).toBeTrue();
    });

    it('solo se comenta un tema abierto y con sesión iniciada', () => {
      iniciarSesionComo('matias');
      expect(foro.puedeComentar(abierto)).toBeTrue();
      expect(foro.puedeComentar(cerrado)).toBeFalse();
      expect(foro.puedeComentar(baneado)).toBeFalse();
    });

    it('el autor edita su comentario si no está baneado y siempre puede eliminarlo', () => {
      iniciarSesionComo('camila');
      expect(foro.puedeEditarComentario(comentarioPropio)).toBeTrue();
      expect(foro.puedeEditarComentario(comentarioBaneado)).toBeFalse();
      expect(foro.puedeEliminarComentario(comentarioBaneado)).toBeTrue();
      expect(foro.puedeEditarComentario(comentarioAjeno)).toBeFalse();
      expect(foro.puedeEliminarComentario(comentarioAjeno)).toBeFalse();
    });

    it('un moderador elimina comentarios ajenos pero no los edita', () => {
      iniciarSesionComo('MODERADOR');
      expect(foro.puedeEliminarComentario(comentarioAjeno)).toBeTrue();
      expect(foro.puedeEditarComentario(comentarioAjeno)).toBeFalse();
    });
  });

  describe('abrirTema', () => {
    beforeEach(async () => {
      await sembrar();
    });

    it('pide el tema sumando la visita y sus comentarios', async () => {
      const promesa = foro.abrirTema(2);
      (await siguiente('GET', '/api/temas/2?sumarVisita=true')).flush(temaDto(2, { vistas: 51, cantidadComentarios: 2 }));
      (await siguiente('GET', '/api/temas/2/comentarios')).flush(
        hal('comentarios', [comentarioDto(5, 2, { fechaCreacion: '2026-11-02T18:00:00' }), comentarioDto(4, 2)]),
      );
      const r = await promesa;

      expect(r.ok).toBeTrue();
      expect(r.mensaje).toBe('');
      expect(r.dato?.vistas).toBe(51);
      expect(foro.temaPorId(2)?.vistas).toBe(51);
      expect(foro.comentariosDeTema(2).map((c) => c.id)).toEqual([4, 5]);
    });

    it('reemplaza los comentarios que había de ese tema', async () => {
      await sembrarComentarios(1, [comentarioDto(1, 1), comentarioDto(2, 1)]);
      const promesa = foro.abrirTema(1);
      (await siguiente('GET', '/api/temas/1?sumarVisita=true')).flush(temaDto(1));
      (await siguiente('GET', '/api/temas/1/comentarios')).flush(hal('comentarios', [comentarioDto(2, 1)]));
      await promesa;

      expect(foro.comentariosDeTema(1).map((c) => c.id)).toEqual([2]);
    });

    it('si el tema ya no existe lo marca como no encontrado y lo saca de la caché con sus comentarios', async () => {
      await sembrarComentarios(1, [comentarioDto(1, 1)]);
      const promesa = foro.abrirTema(1);
      fallar(await siguiente('GET', '/api/temas/1?sumarVisita=true'), 404, 'Tema no encontrado');

      expect(await promesa).toEqual({ ok: false, mensaje: 'El tema no existe.', noEncontrado: true });
      expect(foro.temaPorId(1)).toBeUndefined();
      expect(foro.temasVisibles().map((t) => t.id)).not.toContain(1);
      expect(foro.comentariosDeTema(1)).toEqual([]);
      expect(foro.temaPorId(2)).toBeDefined();
      http.expectNone('/api/temas/1/comentarios');
    });

    it('un 404 al pedir los comentarios también cuenta como tema inexistente', async () => {
      const promesa = foro.abrirTema(1);
      (await siguiente('GET', '/api/temas/1?sumarVisita=true')).flush(temaDto(1));
      fallar(await siguiente('GET', '/api/temas/1/comentarios'), 404, 'Tema no encontrado');
      const r = await promesa;

      expect(r.noEncontrado).toBeTrue();
      expect(r.mensaje).toBe('El tema no existe.');
      expect(foro.temaPorId(1)).toBeUndefined();
    });

    it('otros errores devuelven el mensaje del backend y dejan el tema en caché', async () => {
      const promesa = foro.abrirTema(2);
      fallar(await siguiente('GET', '/api/temas/2?sumarVisita=true'), 403, 'No puedes ver este tema');
      const r = await promesa;

      expect(r).toEqual({ ok: false, mensaje: 'No puedes ver este tema.' });
      expect(r.noEncontrado).toBeUndefined();
      expect(foro.temaPorId(2)).toBeDefined();
    });
  });

  describe('publicarTema', () => {
    const datos = { titulo: '  Mi primer tema  ', categoriaId: '2' as unknown as number, contenido: ' Un contenido con más de veinte caracteres. ' };

    beforeEach(async () => {
      await sembrar();
    });

    it('pide iniciar sesión', async () => {
      expect(await foro.publicarTema(datos)).toEqual({ ok: false, mensaje: 'Debes iniciar sesión para publicar.' });
    });

    it('rechaza una categoría que no existe', async () => {
      iniciarSesionComo('camila');
      const r = await foro.publicarTema({ ...datos, categoriaId: 99 });
      expect(r).toEqual({ ok: false, mensaje: 'La categoría elegida no existe.' });
    });

    it('envía los datos limpios y agrega el tema a la caché', async () => {
      iniciarSesionComo('camila');
      const promesa = foro.publicarTema(datos);
      const req = await siguiente('POST', '/api/temas');
      expect(req.request.body).toEqual({
        categoriaId: 2,
        titulo: 'Mi primer tema',
        contenido: 'Un contenido con más de veinte caracteres.',
      });
      req.flush(temaDto(8, { categoriaId: 2, titulo: 'Mi primer tema', cantidadComentarios: 0 }));
      const r = await promesa;

      expect(r.ok).toBeTrue();
      expect(r.mensaje).toBe('Tu tema quedó publicado.');
      expect(r.dato?.id).toBe(8);
      expect(foro.temasVisibles().map((t) => t.id)).toContain(8);
      expect(ids(foro.misTemas())[0]).toBe(8);
    });

    it('muestra el primer detalle de validación del backend', async () => {
      iniciarSesionComo('camila');
      const promesa = foro.publicarTema(datos);
      const e = errorApi(400, 'Datos inválidos', { titulo: 'El título es obligatorio' });
      (await siguiente('POST', '/api/temas')).flush(e.body, e.opts);

      expect(await promesa).toEqual({ ok: false, mensaje: 'El título es obligatorio.' });
      expect(foro.temaPorId(8)).toBeUndefined();
    });
  });

  describe('editarTema', () => {
    const datos = { titulo: ' Título corregido ', categoriaId: 3, contenido: ' Contenido corregido, con más de veinte caracteres. ' };

    beforeEach(async () => {
      await sembrar([...TEMAS_DTO(), TEMA_BANEADO_DTO()]);
    });

    it('avisa si el tema no existe', async () => {
      iniciarSesionComo('camila');
      expect(await foro.editarTema(99, datos)).toEqual({ ok: false, mensaje: 'El tema no existe.' });
    });

    it('solo el autor puede editar', async () => {
      iniciarSesionComo('MODERADOR');
      expect((await foro.editarTema(1, datos)).mensaje).toBe('Solo el autor puede editar este tema.');
    });

    it('el autor no puede editar su tema baneado', async () => {
      iniciarSesionComo('matias');
      expect((await foro.editarTema(7, datos)).mensaje).toBe('Solo el autor puede editar este tema.');
    });

    it('rechaza una categoría que no existe', async () => {
      iniciarSesionComo('camila');
      expect((await foro.editarTema(1, { ...datos, categoriaId: 99 })).mensaje).toBe('La categoría elegida no existe.');
    });

    it('guarda los cambios y actualiza la caché', async () => {
      iniciarSesionComo('camila');
      const promesa = foro.editarTema(1, datos);
      const req = await siguiente('PUT', '/api/temas/1');
      expect(req.request.body).toEqual({
        titulo: 'Título corregido',
        categoriaId: 3,
        contenido: 'Contenido corregido, con más de veinte caracteres.',
      });
      req.flush(temaDto(1, { titulo: 'Título corregido', categoriaId: 3, categoria: 'Cine y Series' }));
      const r = await promesa;

      expect(r.ok).toBeTrue();
      expect(r.mensaje).toBe('Los cambios del tema quedaron guardados.');
      expect(foro.temaPorId(1)?.titulo).toBe('Título corregido');
      expect(ids(foro.temasDeCategoria(3))).toContain(1);
    });

    it('devuelve el error del backend y no toca la caché', async () => {
      iniciarSesionComo('camila');
      const promesa = foro.editarTema(1, datos);
      fallar(await siguiente('PUT', '/api/temas/1'), 403, 'No eres el autor del tema');

      expect(await promesa).toEqual({ ok: false, mensaje: 'No eres el autor del tema.' });
      expect(foro.temaPorId(1)?.titulo).toBe('Tema de prueba 1');
    });
  });

  describe('alternarEstadoTema', () => {
    beforeEach(async () => {
      await sembrar([...TEMAS_DTO(), TEMA_BANEADO_DTO()]);
    });

    it('avisa si el tema no existe', async () => {
      iniciarSesionComo('camila');
      expect((await foro.alternarEstadoTema(99)).mensaje).toBe('El tema no existe.');
    });

    it('un usuario no cambia el estado de un tema ajeno', async () => {
      iniciarSesionComo('camila');
      expect(await foro.alternarEstadoTema(2)).toEqual({
        ok: false,
        mensaje: 'No tienes permiso para cambiar el estado de este tema.',
      });
    });

    it('nadie cambia el estado de un tema baneado', async () => {
      iniciarSesionComo('ADMIN');
      expect((await foro.alternarEstadoTema(7)).ok).toBeFalse();
    });

    it('el autor cierra su tema abierto', async () => {
      iniciarSesionComo('camila');
      const promesa = foro.alternarEstadoTema(1);
      const req = await siguiente('PUT', '/api/temas/1');
      expect(req.request.body).toEqual({ estado: 'CERRADO' });
      req.flush(temaDto(1, { estado: 'CERRADO' }));
      const r = await promesa;

      expect(r.mensaje).toBe('El tema quedó cerrado. Ya no recibe comentarios.');
      expect(r.dato?.estado).toBe('CERRADO');
      expect(foro.puedeComentar(foro.temaPorId(1)!)).toBeFalse();
    });

    it('el autor reabre su tema cerrado', async () => {
      iniciarSesionComo('camila');
      const promesa = foro.alternarEstadoTema(3);
      const req = await siguiente('PUT', '/api/temas/3');
      expect(req.request.body).toEqual({ estado: 'ABIERTO' });
      req.flush(temaDto(3, { estado: 'ABIERTO' }));

      expect((await promesa).mensaje).toBe('El tema volvió a abrirse.');
      expect(foro.temaPorId(3)?.estado).toBe('ABIERTO');
    });

    it('un moderador cierra un tema ajeno', async () => {
      iniciarSesionComo('MODERADOR');
      const promesa = foro.alternarEstadoTema(2);
      (await siguiente('PUT', '/api/temas/2')).flush(temaDto(2, { estado: 'CERRADO' }));
      expect((await promesa).ok).toBeTrue();
    });

    it('devuelve el error del backend', async () => {
      iniciarSesionComo('camila');
      const promesa = foro.alternarEstadoTema(1);
      fallar(await siguiente('PUT', '/api/temas/1'), 409, 'El tema cambió');
      expect(await promesa).toEqual({ ok: false, mensaje: 'El tema cambió.' });
      expect(foro.temaPorId(1)?.estado).toBe('ABIERTO');
    });
  });

  describe('eliminarTema', () => {
    beforeEach(async () => {
      await sembrar();
    });

    it('avisa si el tema no existe', async () => {
      iniciarSesionComo('camila');
      expect((await foro.eliminarTema(99)).mensaje).toBe('El tema no existe.');
    });

    it('un usuario no elimina un tema ajeno', async () => {
      iniciarSesionComo('camila');
      expect(await foro.eliminarTema(2)).toEqual({ ok: false, mensaje: 'No tienes permiso para eliminar este tema.' });
    });

    it('el autor elimina su tema y sus comentarios salen de la caché', async () => {
      iniciarSesionComo('camila');
      await sembrarComentarios(1, [comentarioDto(1, 1), comentarioDto(2, 1)]);
      const promesa = foro.eliminarTema(1);
      (await siguiente('DELETE', '/api/temas/1')).flush(null);
      const r = await promesa;

      expect(r).toEqual({ ok: true, mensaje: 'El tema y sus comentarios fueron eliminados.', dato: undefined });
      expect(foro.temaPorId(1)).toBeUndefined();
      expect(foro.comentariosDeTema(1)).toEqual([]);
    });

    it('un moderador elimina un tema ajeno', async () => {
      iniciarSesionComo('MODERADOR');
      const promesa = foro.eliminarTema(2);
      (await siguiente('DELETE', '/api/temas/2')).flush(null);
      expect((await promesa).ok).toBeTrue();
    });

    it('si el backend falla el tema sigue en la caché', async () => {
      iniciarSesionComo('camila');
      const promesa = foro.eliminarTema(1);
      fallar(await siguiente('DELETE', '/api/temas/1'), 500, 'No se pudo eliminar');
      expect(await promesa).toEqual({ ok: false, mensaje: 'No se pudo eliminar.' });
      expect(foro.temaPorId(1)).toBeDefined();
    });
  });

  describe('comentar', () => {
    beforeEach(async () => {
      await sembrar([...TEMAS_DTO(), TEMA_BANEADO_DTO()]);
    });

    it('pide iniciar sesión aunque el tema no exista', async () => {
      expect(await foro.comentar(99, 'Hola')).toEqual({ ok: false, mensaje: 'Debes iniciar sesión para comentar.' });
    });

    it('avisa si el tema no existe', async () => {
      iniciarSesionComo('camila');
      expect((await foro.comentar(99, 'Hola')).mensaje).toBe('El tema no existe.');
    });

    it('para un usuario, un tema baneado no existe', async () => {
      iniciarSesionComo('camila');
      expect((await foro.comentar(7, 'Hola')).mensaje).toBe('El tema no existe.');
    });

    it('no se comenta un tema cerrado', async () => {
      iniciarSesionComo('matias');
      expect(await foro.comentar(3, 'Hola')).toEqual({
        ok: false,
        mensaje: 'El tema está cerrado y no recibe comentarios.',
      });
    });

    it('un moderador ve el tema baneado pero tampoco lo puede comentar', async () => {
      iniciarSesionComo('MODERADOR');
      expect((await foro.comentar(7, 'Hola')).mensaje).toBe('El tema está baneado y no recibe comentarios.');
    });

    it('publica el comentario y refresca el tema sin sumar visita', async () => {
      iniciarSesionComo('camila');
      const promesa = foro.comentar(2, '  Muy buen aporte  ');
      const req = await siguiente('POST', '/api/temas/2/comentarios');
      expect(req.request.body).toEqual({ contenido: 'Muy buen aporte' });
      req.flush(comentarioDto(10, 2, { usuarioId: 3, autor: 'camila.diaz', contenido: 'Muy buen aporte' }));
      (await siguiente('GET', '/api/temas/2?sumarVisita=false')).flush(
        temaDto(2, { categoriaId: 2, usuarioId: 4, autor: 'matias.soto', vistas: 50, cantidadComentarios: 2 }),
      );
      const r = await promesa;

      expect(r.ok).toBeTrue();
      expect(r.mensaje).toBe('Tu comentario quedó publicado.');
      expect(r.dato?.id).toBe(10);
      expect(foro.comentariosDeTema(2).map((c) => c.id)).toEqual([10]);
      expect(foro.temaPorId(2)?.cantidadComentarios).toBe(2);
    });

    it('si el refresco del tema falla igual informa éxito', async () => {
      iniciarSesionComo('camila');
      const promesa = foro.comentar(2, 'Muy buen aporte');
      (await siguiente('POST', '/api/temas/2/comentarios')).flush(comentarioDto(10, 2, { usuarioId: 3 }));
      fallar(await siguiente('GET', '/api/temas/2?sumarVisita=false'), 500, 'Error interno');
      const r = await promesa;

      expect(r.ok).toBeTrue();
      expect(foro.temaPorId(2)?.cantidadComentarios).toBe(1);
      expect(foro.comentariosDeTema(2).length).toBe(1);
    });

    it('si el backend rechaza el comentario no refresca el tema', async () => {
      iniciarSesionComo('camila');
      const promesa = foro.comentar(2, 'x');
      fallar(await siguiente('POST', '/api/temas/2/comentarios'), 400, 'El comentario es muy corto');

      expect(await promesa).toEqual({ ok: false, mensaje: 'El comentario es muy corto.' });
      http.expectNone('/api/temas/2?sumarVisita=false');
    });
  });

  describe('editarComentario', () => {
    beforeEach(async () => {
      await sembrar();
      await sembrarComentarios(1, [
        comentarioDto(1, 1, { usuarioId: 3, autor: 'camila.diaz' }),
        comentarioDto(2, 1),
        comentarioDto(3, 1, { usuarioId: 3, autor: 'camila.diaz', baneado: true }),
      ]);
    });

    it('avisa si el comentario no existe', async () => {
      iniciarSesionComo('camila');
      expect(await foro.editarComentario(99, 'Nuevo texto')).toEqual({ ok: false, mensaje: 'El comentario no existe.' });
    });

    it('solo el autor puede editar', async () => {
      iniciarSesionComo('camila');
      expect((await foro.editarComentario(2, 'Nuevo texto')).mensaje).toBe('Solo el autor puede editar este comentario.');
    });

    it('un comentario baneado no se edita', async () => {
      iniciarSesionComo('camila');
      expect((await foro.editarComentario(3, 'Nuevo texto')).ok).toBeFalse();
    });

    it('guarda el texto limpio y actualiza la caché', async () => {
      iniciarSesionComo('camila');
      const promesa = foro.editarComentario(1, '  Texto corregido ');
      const req = await siguiente('PUT', '/api/comentarios/1');
      expect(req.request.body).toEqual({ contenido: 'Texto corregido' });
      req.flush(comentarioDto(1, 1, { usuarioId: 3, autor: 'camila.diaz', contenido: 'Texto corregido' }));
      const r = await promesa;

      expect(r.mensaje).toBe('El comentario quedó actualizado.');
      expect(r.dato?.contenido).toBe('Texto corregido');
      expect(foro.comentariosDeTema(1).find((c) => c.id === 1)?.contenido).toBe('Texto corregido');
    });

    it('devuelve el error del backend', async () => {
      iniciarSesionComo('camila');
      const promesa = foro.editarComentario(1, 'Texto corregido');
      fallar(await siguiente('PUT', '/api/comentarios/1'), 404, 'Comentario no encontrado');
      expect(await promesa).toEqual({ ok: false, mensaje: 'Comentario no encontrado.' });
    });
  });

  describe('eliminarComentario', () => {
    beforeEach(async () => {
      await sembrar();
      await sembrarComentarios(1, [comentarioDto(1, 1, { usuarioId: 3, autor: 'camila.diaz' }), comentarioDto(2, 1)]);
    });

    it('avisa si el comentario no existe', async () => {
      iniciarSesionComo('camila');
      expect((await foro.eliminarComentario(99)).mensaje).toBe('El comentario no existe.');
    });

    it('un usuario no elimina comentarios ajenos', async () => {
      iniciarSesionComo('camila');
      expect(await foro.eliminarComentario(2)).toEqual({
        ok: false,
        mensaje: 'No tienes permiso para eliminar este comentario.',
      });
    });

    it('el autor lo elimina y se refresca el contador del tema', async () => {
      iniciarSesionComo('camila');
      const promesa = foro.eliminarComentario(1);
      (await siguiente('DELETE', '/api/comentarios/1')).flush(null);
      (await siguiente('GET', '/api/temas/1?sumarVisita=false')).flush(temaDto(1, { cantidadComentarios: 0 }));
      const r = await promesa;

      expect(r).toEqual({ ok: true, mensaje: 'El comentario fue eliminado.', dato: undefined });
      expect(foro.comentariosDeTema(1).map((c) => c.id)).toEqual([2]);
      expect(foro.temaPorId(1)?.cantidadComentarios).toBe(0);
    });

    it('un moderador elimina un comentario ajeno aunque falle el refresco', async () => {
      iniciarSesionComo('MODERADOR');
      const promesa = foro.eliminarComentario(2);
      (await siguiente('DELETE', '/api/comentarios/2')).flush(null);
      fallar(await siguiente('GET', '/api/temas/1?sumarVisita=false'), 500, 'Error interno');

      expect((await promesa).ok).toBeTrue();
      expect(foro.comentariosDeTema(1).map((c) => c.id)).toEqual([1]);
    });

    it('si el backend falla no refresca y el comentario sigue', async () => {
      iniciarSesionComo('camila');
      const promesa = foro.eliminarComentario(1);
      fallar(await siguiente('DELETE', '/api/comentarios/1'), 409, 'No se pudo eliminar');

      expect(await promesa).toEqual({ ok: false, mensaje: 'No se pudo eliminar.' });
      expect(foro.comentariosDeTema(1).length).toBe(2);
    });
  });
});
