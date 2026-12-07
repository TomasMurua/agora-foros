import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Tema } from '../models/foro.model';
import { Norma, Sancion } from '../models/moderacion.model';
import { CategoriaRepository, TemaRepository } from '../repositories/foro.repository';
import { NormaRepository, ReporteRepository, SancionRepository } from '../repositories/moderacion.repository';
import { UsuarioRepository } from '../repositories/usuario.repository';
import {
  CATEGORIAS_DTO,
  NORMAS_DTO,
  ROLES_DTO,
  TEMAS_DTO,
  TEMA_BANEADO_DTO,
  USUARIOS_DTO,
  reporteDto,
  sancionDto,
  usuarioDto,
} from '../../../testing/datos-prueba';
import { esperar, fallar, hal, iniciarSesionComo, responder } from '../../../testing/http-prueba';
import { AdminFacade, DatosNorma, ICONO_POR_DEFECTO } from './admin.facade';

describe('AdminFacade', () => {
  let admin: AdminFacade;
  let http: HttpTestingController;

  /** Espera a que la fachada haga la siguiente petición y la devuelve sin responderla. */
  async function siguiente(metodo: string, url: string): Promise<TestRequest> {
    await esperar();
    return http.expectOne((r) => r.method === metodo && r.urlWithParams === url, `${metodo} ${url}`);
  }

  async function sembrarUsuarios() {
    await responder(TestBed.inject(UsuarioRepository).cargar(), 'GET', '/api/usuarios', hal('usuarios', USUARIOS_DTO()));
  }

  async function sembrarTemas(temas: Tema[] = [...TEMAS_DTO(), TEMA_BANEADO_DTO()]) {
    await responder(TestBed.inject(TemaRepository).cargar(), 'GET', '/api/temas', hal('temas', temas));
  }

  async function sembrarCategorias() {
    await responder(TestBed.inject(CategoriaRepository).cargar(), 'GET', '/api/categorias', hal('categorias', CATEGORIAS_DTO()));
  }

  async function sembrarNormas(normas: Norma[] = NORMAS_DTO()) {
    await responder(TestBed.inject(NormaRepository).cargar(), 'GET', '/api/normas', hal('normas', normas));
  }

  async function sembrarReportes(reportes: object[]) {
    await responder(TestBed.inject(ReporteRepository).cargar(true), 'GET', '/api/reportes', hal('reportes', reportes));
  }

  async function sembrarSanciones(sanciones: Sancion[]) {
    await responder(TestBed.inject(SancionRepository).cargar(), 'GET', '/api/sanciones', hal('sanciones', sanciones));
  }

  const SOLO_ADMIN = { ok: false, mensaje: 'Solo un administrador puede hacer esto.' };

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    admin = TestBed.inject(AdminFacade);
  });

  afterEach(() => http.verify());

  it('reexporta el ícono por defecto de las categorías', () => {
    expect(ICONO_POR_DEFECTO).toBe('chat-square-text');
  });

  describe('usuarios y resumen', () => {
    it('antes de cargar no hay cuentas', () => {
      expect(admin.usuariosCargados()).toBeFalse();
      expect(admin.usuarios()).toEqual([]);
      expect(admin.resumen()).toEqual({ total: 0, activos: 0, bloqueados: 0, moderadores: 0 });
    });

    it('cada cuenta trae la cantidad de temas que publicó, incluidos los baneados', async () => {
      await sembrarUsuarios();
      await sembrarTemas();
      const temasPorUsuario = Object.fromEntries(admin.usuarios().map((u) => [u.nombreUsuario, u.temas]));

      expect(admin.usuariosCargados()).toBeTrue();
      expect(temasPorUsuario).toEqual({
        admin: 0,
        moderador: 1,
        'camila.diaz': 2,
        'matias.soto': 3,
        'fernanda.lagos': 0,
      });
    });

    it('el resumen cuenta activos, bloqueados y moderadores (MODERADOR y ADMIN)', async () => {
      await sembrarUsuarios();
      expect(admin.resumen()).toEqual({ total: 5, activos: 4, bloqueados: 1, moderadores: 2 });
    });

    it('esUsuarioActual compara con la sesión', () => {
      expect(admin.esUsuarioActual(1)).toBeFalse();
      iniciarSesionComo('ADMIN');
      expect(admin.esUsuarioActual(1)).toBeTrue();
      expect(admin.esUsuarioActual(3)).toBeFalse();
    });
  });

  describe('cargarUsuarios', () => {
    it('solo un ADMIN puede cargarlas', async () => {
      iniciarSesionComo('MODERADOR');
      expect(await admin.cargarUsuarios()).toEqual(SOLO_ADMIN);
    });

    it('pide la lista de cuentas', async () => {
      iniciarSesionComo('ADMIN');
      const promesa = admin.cargarUsuarios();
      (await siguiente('GET', '/api/usuarios')).flush(hal('usuarios', USUARIOS_DTO()));

      expect(await promesa).toEqual({ ok: true, mensaje: 'Cuentas actualizadas.', dato: undefined });
      expect(admin.usuarios().length).toBe(5);
    });

    it('devuelve el error del backend', async () => {
      iniciarSesionComo('ADMIN');
      const promesa = admin.cargarUsuarios();
      fallar(await siguiente('GET', '/api/usuarios'), 403, 'Acceso denegado');
      expect(await promesa).toEqual({ ok: false, mensaje: 'Acceso denegado.' });
    });
  });

  describe('reglas sobre la cuenta de otra persona', () => {
    beforeEach(async () => {
      await sembrarUsuarios();
    });

    it('sin ser ADMIN no se cambia ninguna cuenta', async () => {
      iniciarSesionComo('MODERADOR');
      expect(await admin.cambiarRol(3, 'MODERADOR')).toEqual(SOLO_ADMIN);
      expect(await admin.alternarBloqueo(3)).toEqual(SOLO_ADMIN);
      expect(await admin.eliminarUsuario(3)).toEqual(SOLO_ADMIN);
    });

    it('la cuenta debe existir', async () => {
      iniciarSesionComo('ADMIN');
      const noExiste = { ok: false, mensaje: 'La cuenta no existe.' };
      expect(await admin.cambiarRol(99, 'MODERADOR')).toEqual(noExiste);
      expect(await admin.alternarBloqueo(99)).toEqual(noExiste);
      expect(await admin.eliminarUsuario(99)).toEqual(noExiste);
    });

    it('un ADMIN no se cambia a sí mismo desde la administración', async () => {
      iniciarSesionComo('ADMIN');
      const propia = { ok: false, mensaje: 'No puedes cambiar tu propia cuenta desde la administración.' };
      expect(await admin.cambiarRol(1, 'USUARIO')).toEqual(propia);
      expect(await admin.alternarBloqueo(1)).toEqual(propia);
      expect(await admin.eliminarUsuario(1)).toEqual(propia);
    });
  });

  describe('cambiarRol', () => {
    beforeEach(async () => {
      await sembrarUsuarios();
      iniciarSesionComo('ADMIN');
    });

    it('busca el id del rol y actualiza la cuenta', async () => {
      const promesa = admin.cambiarRol(3, 'MODERADOR');
      (await siguiente('GET', '/api/roles')).flush(hal('roles', ROLES_DTO()));
      const put = await siguiente('PUT', '/api/usuarios/3');
      expect(put.request.body).toEqual({ rolId: 2 });
      put.flush(usuarioDto(3, 'camila.diaz', 'Camila Díaz', 'MODERADOR'));

      expect(await promesa).toEqual({ ok: true, mensaje: 'camila.diaz ahora tiene el rol MODERADOR.', dato: undefined });
      expect(admin.usuarios().find((u) => u.id === 3)?.rol).toBe('MODERADOR');
      expect(admin.resumen().moderadores).toBe(3);
    });

    it('pide la lista de roles una sola vez', async () => {
      const primero = admin.cambiarRol(3, 'MODERADOR');
      (await siguiente('GET', '/api/roles')).flush(hal('roles', ROLES_DTO()));
      (await siguiente('PUT', '/api/usuarios/3')).flush(usuarioDto(3, 'camila.diaz', 'Camila Díaz', 'MODERADOR'));
      await primero;

      const segundo = admin.cambiarRol(4, 'ADMIN');
      const put = await siguiente('PUT', '/api/usuarios/4');
      http.expectNone('/api/roles');
      expect(put.request.body).toEqual({ rolId: 1 });
      put.flush(usuarioDto(4, 'matias.soto', 'Matías Soto', 'ADMIN'));

      expect((await segundo).mensaje).toBe('matias.soto ahora tiene el rol ADMIN.');
    });

    it('si el servidor no conoce el rol, no actualiza la cuenta', async () => {
      const promesa = admin.cambiarRol(3, 'MODERADOR');
      (await siguiente('GET', '/api/roles')).flush(hal('roles', ROLES_DTO().filter((r) => r.nombre !== 'MODERADOR')));

      expect(await promesa).toEqual({ ok: false, mensaje: 'El rol MODERADOR no existe en el servidor.' });
      http.expectNone('/api/usuarios/3');
    });

    it('si falla la lista de roles, la vuelve a pedir en el siguiente intento', async () => {
      const fallido = admin.cambiarRol(3, 'MODERADOR');
      fallar(await siguiente('GET', '/api/roles'), 500, 'Error interno');
      expect(await fallido).toEqual({ ok: false, mensaje: 'Error interno.' });

      const reintento = admin.cambiarRol(3, 'MODERADOR');
      (await siguiente('GET', '/api/roles')).flush(hal('roles', ROLES_DTO()));
      (await siguiente('PUT', '/api/usuarios/3')).flush(usuarioDto(3, 'camila.diaz', 'Camila Díaz', 'MODERADOR'));
      expect((await reintento).ok).toBeTrue();
    });

    it('devuelve el error del backend al actualizar', async () => {
      const promesa = admin.cambiarRol(2, 'USUARIO');
      (await siguiente('GET', '/api/roles')).flush(hal('roles', ROLES_DTO()));
      fallar(await siguiente('PUT', '/api/usuarios/2'), 409, 'Debe quedar al menos un moderador');

      expect(await promesa).toEqual({ ok: false, mensaje: 'Debe quedar al menos un moderador.' });
      expect(admin.usuarios().find((u) => u.id === 2)?.rol).toBe('MODERADOR');
    });
  });

  describe('alternarBloqueo', () => {
    beforeEach(async () => {
      await sembrarUsuarios();
      iniciarSesionComo('ADMIN');
    });

    it('bloquea una cuenta activa', async () => {
      const promesa = admin.alternarBloqueo(3);
      const req = await siguiente('PUT', '/api/usuarios/3');
      expect(req.request.body).toEqual({ activo: false });
      req.flush({ ...usuarioDto(3, 'camila.diaz', 'Camila Díaz', 'USUARIO'), activo: false });

      expect(await promesa).toEqual({ ok: true, mensaje: 'La cuenta de camila.diaz quedó bloqueada.', dato: undefined });
      expect(admin.resumen().bloqueados).toBe(2);
    });

    it('reactiva una cuenta bloqueada', async () => {
      const promesa = admin.alternarBloqueo(5);
      const req = await siguiente('PUT', '/api/usuarios/5');
      expect(req.request.body).toEqual({ activo: true });
      req.flush(usuarioDto(5, 'fernanda.lagos', 'Fernanda Lagos', 'USUARIO'));

      expect((await promesa).mensaje).toBe('La cuenta de fernanda.lagos volvió a estar activa.');
      expect(admin.resumen().activos).toBe(5);
    });

    it('devuelve el error del backend', async () => {
      const promesa = admin.alternarBloqueo(3);
      fallar(await siguiente('PUT', '/api/usuarios/3'), 500, 'Error interno');
      expect(await promesa).toEqual({ ok: false, mensaje: 'Error interno.' });
      expect(admin.resumen().bloqueados).toBe(1);
    });
  });

  describe('eliminarUsuario', () => {
    beforeEach(async () => {
      await sembrarUsuarios();
      iniciarSesionComo('ADMIN');
    });

    it('elimina la cuenta y la saca de la tabla', async () => {
      const promesa = admin.eliminarUsuario(4);
      (await siguiente('DELETE', '/api/usuarios/4')).flush(null);

      expect(await promesa).toEqual({ ok: true, mensaje: 'La cuenta de matias.soto fue eliminada.', dato: undefined });
      expect(admin.usuarios().map((u) => u.id)).toEqual([1, 2, 3, 5]);
    });

    it('devuelve el error del backend', async () => {
      const promesa = admin.eliminarUsuario(4);
      fallar(await siguiente('DELETE', '/api/usuarios/4'), 409, 'La cuenta tiene sanciones registradas');

      expect(await promesa).toEqual({ ok: false, mensaje: 'La cuenta tiene sanciones registradas.' });
      expect(admin.resumen().total).toBe(5);
    });
  });

  describe('categorías', () => {
    const nueva = { nombre: '  Libros y Lectura ', descripcion: ' Novelas, ensayos y cómics ' };

    beforeEach(async () => {
      await sembrarCategorias();
      await sembrarTemas();
    });

    it('existeCategoria compara sin mayúsculas ni espacios y puede excluir una', () => {
      expect(admin.existeCategoria('  videojuegos ')).toBeTrue();
      expect(admin.existeCategoria('Videojuegos', 2)).toBeFalse();
      expect(admin.existeCategoria('Videojuegos', 1)).toBeTrue();
      expect(admin.existeCategoria('Libros')).toBeFalse();
    });

    it('temasDeCategoria cuenta todos los temas, también los baneados', () => {
      expect(admin.temasDeCategoria(1)).toBe(3);
      expect(admin.temasDeCategoria(4)).toBe(0);
    });

    describe('crearCategoria', () => {
      it('solo un ADMIN puede crearla', async () => {
        iniciarSesionComo('MODERADOR');
        expect(await admin.crearCategoria(nueva)).toEqual(SOLO_ADMIN);
      });

      it('no permite nombres repetidos', async () => {
        iniciarSesionComo('ADMIN');
        expect(await admin.crearCategoria({ ...nueva, nombre: 'MÚSICA' })).toEqual({
          ok: false,
          mensaje: 'Ya existe una categoría con ese nombre.',
        });
      });

      it('envía los datos limpios y la agrega con su ícono', async () => {
        iniciarSesionComo('ADMIN');
        const promesa = admin.crearCategoria(nueva);
        const req = await siguiente('POST', '/api/categorias');
        expect(req.request.body).toEqual({ nombre: 'Libros y Lectura', descripcion: 'Novelas, ensayos y cómics' });
        req.flush({ id: 6, nombre: 'Libros y Lectura', descripcion: null, cantidadTemas: 0, fechaCreacion: '2026-12-07T10:00:00' });
        const r = await promesa;

        expect(r.ok).toBeTrue();
        expect(r.mensaje).toBe('La categoría "Libros y Lectura" quedó creada.');
        expect(r.dato).toEqual(jasmine.objectContaining({ id: 6, icono: 'book', descripcion: '' }));
        expect(admin.existeCategoria('libros y lectura')).toBeTrue();
      });

      it('devuelve el error del backend', async () => {
        iniciarSesionComo('ADMIN');
        const promesa = admin.crearCategoria(nueva);
        fallar(await siguiente('POST', '/api/categorias'), 409, 'Ya existe una categoría con ese nombre');
        expect(await promesa).toEqual({ ok: false, mensaje: 'Ya existe una categoría con ese nombre.' });
      });
    });

    describe('editarCategoria', () => {
      it('solo un ADMIN puede editarla', async () => {
        iniciarSesionComo('USUARIO');
        expect(await admin.editarCategoria(2, nueva)).toEqual(SOLO_ADMIN);
      });

      it('la categoría debe existir', async () => {
        iniciarSesionComo('ADMIN');
        expect(await admin.editarCategoria(99, nueva)).toEqual({ ok: false, mensaje: 'La categoría no existe.' });
      });

      it('no puede quedar con el nombre de otra categoría', async () => {
        iniciarSesionComo('ADMIN');
        expect((await admin.editarCategoria(2, { ...nueva, nombre: 'Deportes' })).mensaje).toBe(
          'Ya existe una categoría con ese nombre.',
        );
      });

      it('puede conservar su propio nombre', async () => {
        iniciarSesionComo('ADMIN');
        const promesa = admin.editarCategoria(2, { nombre: ' Videojuegos ', descripcion: ' Consolas, PC y móviles ' });
        const req = await siguiente('PUT', '/api/categorias/2');
        expect(req.request.body).toEqual({ nombre: 'Videojuegos', descripcion: 'Consolas, PC y móviles' });
        req.flush({ ...CATEGORIAS_DTO()[1], descripcion: 'Consolas, PC y móviles' });
        const r = await promesa;

        expect(r.mensaje).toBe('La categoría quedó actualizada.');
        expect(r.dato?.descripcion).toBe('Consolas, PC y móviles');
        expect(TestBed.inject(CategoriaRepository).buscarPorId(2)?.descripcion).toBe('Consolas, PC y móviles');
      });

      it('devuelve el error del backend', async () => {
        iniciarSesionComo('ADMIN');
        const promesa = admin.editarCategoria(2, nueva);
        fallar(await siguiente('PUT', '/api/categorias/2'), 400, 'El nombre es muy largo');
        expect(await promesa).toEqual({ ok: false, mensaje: 'El nombre es muy largo.' });
      });
    });

    describe('eliminarCategoria', () => {
      it('solo un ADMIN puede eliminarla', async () => {
        iniciarSesionComo('MODERADOR');
        expect(await admin.eliminarCategoria(4)).toEqual(SOLO_ADMIN);
      });

      it('la categoría debe existir', async () => {
        iniciarSesionComo('ADMIN');
        expect((await admin.eliminarCategoria(99)).mensaje).toBe('La categoría no existe.');
      });

      it('no elimina una categoría con temas y dice cuántos tiene', async () => {
        iniciarSesionComo('ADMIN');
        expect((await admin.eliminarCategoria(1)).mensaje).toBe(
          'No se puede eliminar: la categoría tiene 3 temas. Muévelos o elimínalos primero.',
        );
        expect((await admin.eliminarCategoria(3)).mensaje).toBe(
          'No se puede eliminar: la categoría tiene 1 tema. Muévelos o elimínalos primero.',
        );
      });

      it('elimina una categoría vacía', async () => {
        iniciarSesionComo('ADMIN');
        const promesa = admin.eliminarCategoria(4);
        (await siguiente('DELETE', '/api/categorias/4')).flush(null);

        expect(await promesa).toEqual({ ok: true, mensaje: 'La categoría "Deportes" fue eliminada.', dato: undefined });
        expect(TestBed.inject(CategoriaRepository).buscarPorId(4)).toBeUndefined();
      });

      it('devuelve el error del backend', async () => {
        iniciarSesionComo('ADMIN');
        const promesa = admin.eliminarCategoria(5);
        fallar(await siguiente('DELETE', '/api/categorias/5'), 409, 'La categoría tiene temas');

        expect(await promesa).toEqual({ ok: false, mensaje: 'La categoría tiene temas.' });
        expect(TestBed.inject(CategoriaRepository).buscarPorId(5)).toBeDefined();
      });
    });
  });

  describe('normas', () => {
    const datos: DatosNorma = { titulo: '  Sin datos personales ', descripcion: ' No publiques datos de otras personas. ', gravedad: 'ALTA' };

    beforeEach(async () => {
      await sembrarNormas();
    });

    it('existeNorma compara el título sin mayúsculas y puede excluir una', () => {
      expect(admin.existeNorma(' RESPETO ')).toBeTrue();
      expect(admin.existeNorma('Respeto', 1)).toBeFalse();
      expect(admin.existeNorma('Otra norma')).toBeFalse();
    });

    it('usosDeNorma suma reportes y sanciones que la citan', async () => {
      await sembrarReportes([reporteDto(1), reporteDto(2, { normaId: 1 })]);
      await sembrarSanciones([sancionDto(1), sancionDto(2, { normaId: null, accion: 'RESTAURAR' })]);

      expect(admin.usosDeNorma(1)).toBe(1);
      expect(admin.usosDeNorma(2)).toBe(2);
      expect(admin.usosDeNorma(3)).toBe(0);
    });

    describe('crearNorma', () => {
      it('solo un ADMIN puede crearla', async () => {
        iniciarSesionComo('MODERADOR');
        expect(await admin.crearNorma(datos)).toEqual(SOLO_ADMIN);
      });

      it('no permite títulos repetidos', async () => {
        iniciarSesionComo('ADMIN');
        expect(await admin.crearNorma({ ...datos, titulo: 'sin spam' })).toEqual({
          ok: false,
          mensaje: 'Ya existe una norma con ese título.',
        });
      });

      it('calcula el código siguiente y la crea activa', async () => {
        iniciarSesionComo('ADMIN');
        const promesa = admin.crearNorma(datos);
        const req = await siguiente('POST', '/api/normas');
        expect(req.request.body).toEqual({
          codigo: 'N4',
          titulo: 'Sin datos personales',
          descripcion: 'No publiques datos de otras personas.',
          gravedad: 'ALTA',
          activa: true,
        });
        req.flush({ id: 4, ...req.request.body });
        const r = await promesa;

        expect(r.mensaje).toBe('La norma N4 quedó creada.');
        expect(r.dato?.id).toBe(4);
        expect(admin.existeNorma('Sin datos personales')).toBeTrue();
      });

      it('el código sigue al número más alto e ignora códigos con otro formato', async () => {
        await sembrarNormas([
          { ...NORMAS_DTO()[0], codigo: 'N7' },
          { ...NORMAS_DTO()[1], codigo: 'N2' },
          { ...NORMAS_DTO()[2], codigo: 'REGLA-X' },
        ]);
        iniciarSesionComo('ADMIN');
        const promesa = admin.crearNorma(datos);
        const req = await siguiente('POST', '/api/normas');
        expect(req.request.body.codigo).toBe('N8');
        req.flush({ id: 4, ...req.request.body });
        await promesa;
      });

      it('sin normas el primer código es N1', async () => {
        await sembrarNormas([]);
        iniciarSesionComo('ADMIN');
        const promesa = admin.crearNorma(datos);
        const req = await siguiente('POST', '/api/normas');
        expect(req.request.body.codigo).toBe('N1');
        req.flush({ id: 1, ...req.request.body });
        expect((await promesa).mensaje).toBe('La norma N1 quedó creada.');
      });

      it('devuelve el error del backend', async () => {
        iniciarSesionComo('ADMIN');
        const promesa = admin.crearNorma(datos);
        fallar(await siguiente('POST', '/api/normas'), 409, 'El código N4 ya existe');
        expect(await promesa).toEqual({ ok: false, mensaje: 'El código N4 ya existe.' });
      });
    });

    describe('editarNorma', () => {
      it('solo un ADMIN puede editarla', async () => {
        iniciarSesionComo('USUARIO');
        expect(await admin.editarNorma(1, datos)).toEqual(SOLO_ADMIN);
      });

      it('la norma debe existir', async () => {
        iniciarSesionComo('ADMIN');
        expect(await admin.editarNorma(99, datos)).toEqual({ ok: false, mensaje: 'La norma no existe.' });
      });

      it('no puede quedar con el título de otra norma', async () => {
        iniciarSesionComo('ADMIN');
        expect((await admin.editarNorma(1, { ...datos, titulo: 'Sin spam' })).mensaje).toBe(
          'Ya existe una norma con ese título.',
        );
      });

      it('conserva el código y el estado activo', async () => {
        iniciarSesionComo('ADMIN');
        const promesa = admin.editarNorma(3, { ...datos, titulo: ' Tema correcto ' });
        const req = await siguiente('PUT', '/api/normas/3');
        expect(req.request.body).toEqual({
          codigo: 'N3',
          titulo: 'Tema correcto',
          descripcion: 'No publiques datos de otras personas.',
          gravedad: 'ALTA',
          activa: false,
        });
        req.flush({ id: 3, ...req.request.body });
        const r = await promesa;

        expect(r.mensaje).toBe('La norma N3 quedó actualizada.');
        expect(TestBed.inject(NormaRepository).buscarPorId(3)?.gravedad).toBe('ALTA');
      });

      it('devuelve el error del backend', async () => {
        iniciarSesionComo('ADMIN');
        const promesa = admin.editarNorma(1, datos);
        fallar(await siguiente('PUT', '/api/normas/1'), 400, 'La descripción es muy corta');
        expect(await promesa).toEqual({ ok: false, mensaje: 'La descripción es muy corta.' });
      });
    });

    describe('alternarNorma', () => {
      it('solo un ADMIN puede activarla o desactivarla', async () => {
        iniciarSesionComo('MODERADOR');
        expect(await admin.alternarNorma(1)).toEqual(SOLO_ADMIN);
      });

      it('la norma debe existir', async () => {
        iniciarSesionComo('ADMIN');
        expect((await admin.alternarNorma(99)).mensaje).toBe('La norma no existe.');
      });

      it('desactiva una norma activa sin cambiar sus otros datos', async () => {
        iniciarSesionComo('ADMIN');
        const promesa = admin.alternarNorma(1);
        const req = await siguiente('PUT', '/api/normas/1');
        expect(req.request.body).toEqual({
          codigo: 'N1',
          titulo: 'Respeto',
          descripcion: 'Sin insultos ni ataques personales.',
          gravedad: 'ALTA',
          activa: false,
        });
        req.flush({ ...NORMAS_DTO()[0], activa: false });
        const r = await promesa;

        expect(r.mensaje).toBe('La norma N1 quedó desactivada.');
        expect(r.dato?.activa).toBeFalse();
      });

      it('activa una norma desactivada', async () => {
        iniciarSesionComo('ADMIN');
        const promesa = admin.alternarNorma(3);
        const req = await siguiente('PUT', '/api/normas/3');
        expect(req.request.body.activa).toBeTrue();
        req.flush({ ...NORMAS_DTO()[2], activa: true });

        expect((await promesa).mensaje).toBe('La norma N3 volvió a estar activa.');
      });

      it('devuelve el error del backend', async () => {
        iniciarSesionComo('ADMIN');
        const promesa = admin.alternarNorma(1);
        fallar(await siguiente('PUT', '/api/normas/1'), 500, 'Error interno');
        expect(await promesa).toEqual({ ok: false, mensaje: 'Error interno.' });
        expect(TestBed.inject(NormaRepository).buscarPorId(1)?.activa).toBeTrue();
      });
    });

    describe('eliminarNorma', () => {
      it('solo un ADMIN puede eliminarla', async () => {
        iniciarSesionComo('MODERADOR');
        expect(await admin.eliminarNorma(3)).toEqual(SOLO_ADMIN);
      });

      it('la norma debe existir', async () => {
        iniciarSesionComo('ADMIN');
        expect((await admin.eliminarNorma(99)).mensaje).toBe('La norma no existe.');
      });

      it('no elimina una norma citada y dice cuántas veces', async () => {
        await sembrarReportes([reporteDto(1), reporteDto(2, { normaId: 1 })]);
        await sembrarSanciones([sancionDto(1)]);
        iniciarSesionComo('ADMIN');

        expect((await admin.eliminarNorma(1)).mensaje).toBe(
          'No se puede eliminar: la citan un reporte o sanción. Desactívala en su lugar.',
        );
        expect((await admin.eliminarNorma(2)).mensaje).toBe(
          'No se puede eliminar: la citan 2 reportes o sanciones. Desactívala en su lugar.',
        );
      });

      it('elimina una norma sin usos', async () => {
        iniciarSesionComo('ADMIN');
        const promesa = admin.eliminarNorma(3);
        (await siguiente('DELETE', '/api/normas/3')).flush(null);

        expect(await promesa).toEqual({ ok: true, mensaje: 'La norma N3 fue eliminada.', dato: undefined });
        expect(TestBed.inject(NormaRepository).buscarPorId(3)).toBeUndefined();
      });

      it('devuelve el error del backend', async () => {
        iniciarSesionComo('ADMIN');
        const promesa = admin.eliminarNorma(3);
        fallar(await siguiente('DELETE', '/api/normas/3'), 409, 'La norma está en uso');
        expect(await promesa).toEqual({ ok: false, mensaje: 'La norma está en uso.' });
      });
    });
  });
});
