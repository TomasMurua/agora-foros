import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Comentario, Tema } from '../models/foro.model';
import { DatosReporte, Norma, Sancion } from '../models/moderacion.model';
import { ComentarioRepository, TemaRepository } from '../repositories/foro.repository';
import { NormaRepository, ReporteRepository, SancionRepository } from '../repositories/moderacion.repository';
import {
  NORMAS_DTO,
  TEMAS_DTO,
  TEMA_BANEADO_DTO,
  USUARIOS_DTO,
  comentarioDto,
  reporteDto,
  sancionDto,
  temaDto,
} from '../../../testing/datos-prueba';
import { esperar, fallar, hal, iniciarSesionComo, responder } from '../../../testing/http-prueba';
import { ModeracionFacade } from './moderacion.facade';

describe('ModeracionFacade', () => {
  let moderacion: ModeracionFacade;
  let http: HttpTestingController;

  /** Espera a que la fachada haga la siguiente petición y la devuelve sin responderla. */
  async function siguiente(metodo: string, url: string): Promise<TestRequest> {
    await esperar();
    return http.expectOne((r) => r.method === metodo && r.urlWithParams === url, `${metodo} ${url}`);
  }

  // ---- Datos de prueba ----

  const TEXTO_LARGO = 'Este comentario es largo a propósito para revisar que el extracto se corte en noventa caracteres exactos.';

  /** 10 es de matías en el tema 1, 11 es de camila en el tema 2 y 12 está baneado. */
  const COMENTARIOS = (): Comentario[] => [
    comentarioDto(10, 1),
    comentarioDto(11, 2, { usuarioId: 3, autor: 'camila.diaz' }),
    comentarioDto(12, 4, { baneado: true, contenido: TEXTO_LARGO }),
  ];

  /**
   * 1 y 2 pendientes (camila reportó el tema 2 de matías y su comentario 10), 3 y 5 cerrados de camila,
   * 4 cerrado de matías sobre el tema 1 de camila.
   */
  const REPORTES = () => [
    reporteDto(5, { estado: 'DESCARTADO', tipoContenido: 'COMENTARIO', contenidoId: 99, fechaResolucion: null }),
    reporteDto(4, {
      estado: 'DESCARTADO',
      contenidoId: 1,
      usuarioId: 4,
      reportadoPor: 'matias.soto',
      resueltoPor: 'moderador',
      observacion: 'No infringe las normas',
      fechaResolucion: '2026-11-21T10:00:00',
    }),
    reporteDto(3, {
      estado: 'RESUELTO',
      contenidoId: 7,
      resueltoPor: 'moderador',
      observacion: 'Contenido baneado',
      fechaResolucion: '2026-11-20T10:00:00',
    }),
    reporteDto(2, { tipoContenido: 'COMENTARIO', contenidoId: 10, normaId: 1, norma: 'N1 Respeto' }),
    reporteDto(1),
  ];

  /** 1 baneó el tema 7, 2 restauró el comentario 12 y 3 apunta a un tema que ya no existe. */
  const SANCIONES = (): Sancion[] => [
    sancionDto(1),
    sancionDto(2, { accion: 'RESTAURAR', tipoContenido: 'COMENTARIO', contenidoId: 12, normaId: null, norma: null }),
    sancionDto(3, { contenidoId: 99 }),
  ];

  async function sembrarNormas(normas: Norma[] = NORMAS_DTO()) {
    await responder(TestBed.inject(NormaRepository).cargar(), 'GET', '/api/normas', hal('normas', normas));
  }

  async function sembrarTemas(temas: Tema[] = [...TEMAS_DTO(), TEMA_BANEADO_DTO()]) {
    await responder(TestBed.inject(TemaRepository).cargar(), 'GET', '/api/temas', hal('temas', temas));
  }

  async function sembrarComentarios(comentarios: Comentario[] = COMENTARIOS()) {
    await responder(TestBed.inject(ComentarioRepository).cargar(), 'GET', '/api/comentarios', hal('comentarios', comentarios));
  }

  async function sembrarReportes(reportes: object[] = REPORTES()) {
    await responder(TestBed.inject(ReporteRepository).cargar(true), 'GET', '/api/reportes', hal('reportes', reportes));
  }

  async function sembrarSanciones(sanciones: Sancion[] = SANCIONES()) {
    await responder(TestBed.inject(SancionRepository).cargar(), 'GET', '/api/sanciones', hal('sanciones', sanciones));
  }

  async function sembrarTodo() {
    await sembrarNormas();
    await sembrarTemas();
    await sembrarComentarios();
    await sembrarReportes();
    await sembrarSanciones();
  }

  const idsReportes = (lista: { reporte: { id: number } }[]) => lista.map((d) => d.reporte.id);

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    moderacion = TestBed.inject(ModeracionFacade);
  });

  afterEach(() => http.verify());

  describe('listas calculadas', () => {
    beforeEach(async () => {
      await sembrarNormas([...NORMAS_DTO()].reverse());
      await sembrarTemas();
      await sembrarComentarios();
      await sembrarReportes();
      await sembrarSanciones();
    });

    it('normas ordenadas por id y normasActivas sin las desactivadas', () => {
      expect(moderacion.normas().map((n) => n.codigo)).toEqual(['N1', 'N2', 'N3']);
      expect(moderacion.normasActivas().map((n) => n.codigo)).toEqual(['N1', 'N2']);
    });

    it('reportesPendientes en orden de llegada y con el contenido resuelto', () => {
      const pendientes = moderacion.reportesPendientes();
      expect(idsReportes(pendientes)).toEqual([1, 2]);

      const [deTema, deComentario] = pendientes;
      expect(deTema.tema?.id).toBe(2);
      expect(deTema.comentario).toBeUndefined();
      expect(deTema.norma?.codigo).toBe('N2');
      expect(deTema.extracto).toBe('Tema de prueba 2');
      expect(deTema.temaId).toBe(2);
      expect(deTema.reporte.reportante).toBe('camila.diaz');

      expect(deComentario.tema).toBeUndefined();
      expect(deComentario.comentario?.id).toBe(10);
      expect(deComentario.norma?.codigo).toBe('N1');
      expect(deComentario.extracto).toBe('Comentario 10 del tema 1');
      expect(deComentario.temaId).toBe(1);
    });

    it('reportesCerrados del más reciente al más antiguo; los sin fecha de resolución al final', () => {
      const cerrados = moderacion.reportesCerrados();
      expect(idsReportes(cerrados)).toEqual([4, 3, 5]);
      expect(cerrados[0].reporte.resolucion).toBe('No infringe las normas');
      expect(cerrados[0].reporte.resueltoPor).toBe('moderador');
      expect(cerrados[2].extracto).toBe('Comentario eliminado');
      expect(cerrados[2].temaId).toBeNull();
    });

    it('el cerrado sin fecha de resolución queda al final aunque llegue último', async () => {
      await sembrarReportes([
        reporteDto(3, { estado: 'RESUELTO', fechaResolucion: '2026-11-20T10:00:00' }),
        reporteDto(5, { estado: 'DESCARTADO', fechaResolucion: null }),
      ]);
      expect(idsReportes(moderacion.reportesCerrados())).toEqual([3, 5]);
    });

    it('cantidadPendientes solo cuenta para moderadores', () => {
      expect(moderacion.cantidadPendientes()).toBe(0);
      iniciarSesionComo('USUARIO');
      expect(moderacion.cantidadPendientes()).toBe(0);
      iniciarSesionComo('MODERADOR');
      expect(moderacion.cantidadPendientes()).toBe(2);
    });

    it('misReportes trae los de la persona con sesión, los más nuevos primero', () => {
      expect(moderacion.misReportes()).toEqual([]);
      iniciarSesionComo('camila');
      expect(idsReportes(moderacion.misReportes())).toEqual([5, 3, 2, 1]);
      iniciarSesionComo('matias');
      expect(idsReportes(moderacion.misReportes())).toEqual([4]);
    });

    it('temasBaneados, comentariosBaneados y todosLosTemas', () => {
      expect(moderacion.temasBaneados().map((t) => t.id)).toEqual([7]);
      expect(moderacion.comentariosBaneados().map((c) => c.id)).toEqual([12]);
      expect(moderacion.todosLosTemas().map((t) => t.id)).toEqual([7, 5, 4, 3, 2, 1]);
    });

    it('sanciones de la más nueva a la más antigua, con norma y contenido resueltos', () => {
      const [eliminada, restauracion, baneo] = moderacion.sanciones();

      expect(eliminada.sancion.id).toBe(3);
      expect(eliminada.extracto).toBe('Tema eliminado');
      expect(eliminada.temaId).toBeNull();

      expect(restauracion.sancion.id).toBe(2);
      expect(restauracion.norma).toBeUndefined();
      expect(restauracion.extracto).toBe(`${TEXTO_LARGO.slice(0, 90)}...`);
      expect(restauracion.temaId).toBe(4);

      expect(baneo.sancion.id).toBe(1);
      expect(baneo.norma?.titulo).toBe('Sin spam');
      expect(baneo.extracto).toBe('Vendo cuentas');
      expect(baneo.temaId).toBe(7);
    });

    it('normaPorId acepta null y devuelve undefined si no existe', () => {
      expect(moderacion.normaPorId(null)).toBeUndefined();
      expect(moderacion.normaPorId(2)?.codigo).toBe('N2');
      expect(moderacion.normaPorId(99)).toBeUndefined();
    });
  });

  describe('describirContenido', () => {
    it('antes de cargar las listas muestra el número del contenido', () => {
      expect(moderacion.describirContenido('TEMA', 99)).toEqual({ extracto: 'Tema #99', temaId: null });
      expect(moderacion.describirContenido('COMENTARIO', 99)).toEqual({ extracto: 'Comentario #99', temaId: null });
    });

    it('con las listas cargadas, lo que falta se muestra como eliminado', async () => {
      await sembrarTemas();
      await sembrarComentarios();
      expect(moderacion.describirContenido('TEMA', 99)).toEqual({ extracto: 'Tema eliminado', temaId: null });
      expect(moderacion.describirContenido('COMENTARIO', 99)).toEqual({ extracto: 'Comentario eliminado', temaId: null });
    });

    it('lo que falta porque un moderador lo baneó se muestra como retirado', async () => {
      await sembrarTemas();
      await sembrarComentarios();
      expect(moderacion.describirContenido('TEMA', 99, true)).toEqual({
        extracto: 'Tema retirado por moderación',
        temaId: null,
      });
      expect(moderacion.describirContenido('COMENTARIO', 99, true)).toEqual({
        extracto: 'Comentario retirado por moderación',
        temaId: null,
      });
    });

    it('corta los comentarios de más de 90 caracteres', async () => {
      const justo = 'a'.repeat(90);
      await sembrarComentarios([comentarioDto(1, 3, { contenido: justo }), comentarioDto(2, 3, { contenido: `${justo}b` })]);

      expect(moderacion.describirContenido('COMENTARIO', 1)).toEqual({ extracto: justo, temaId: 3 });
      expect(moderacion.describirContenido('COMENTARIO', 2).extracto).toBe(`${justo}...`);
    });
  });

  describe('recargar', () => {
    it('sin sesión solo pide las normas y olvida reportes y sanciones', async () => {
      await sembrarReportes();
      await sembrarSanciones();
      const promesa = moderacion.recargar();
      (await siguiente('GET', '/api/normas')).flush(hal('normas', NORMAS_DTO()));

      expect(await promesa).toEqual({ ok: true, mensaje: 'Datos de moderación actualizados.', dato: undefined });
      expect(moderacion.normas().length).toBe(3);
      expect(TestBed.inject(ReporteRepository).todos()).toEqual([]);
      expect(moderacion.sanciones()).toEqual([]);
    });

    it('un USUARIO pide sus propios reportes y no ve sanciones', async () => {
      await sembrarSanciones();
      iniciarSesionComo('USUARIO');
      const promesa = moderacion.recargar();
      (await siguiente('GET', '/api/normas')).flush(hal('normas', NORMAS_DTO()));
      (await siguiente('GET', '/api/reportes/mios')).flush(hal('reportes', [reporteDto(1)]));

      expect((await promesa).ok).toBeTrue();
      expect(idsReportes(moderacion.misReportes())).toEqual([1]);
      expect(moderacion.sanciones()).toEqual([]);
    });

    it('un MODERADOR pide todos los reportes y las sanciones', async () => {
      iniciarSesionComo('MODERADOR');
      const promesa = moderacion.recargar();
      (await siguiente('GET', '/api/normas')).flush(hal('normas', NORMAS_DTO()));
      (await siguiente('GET', '/api/reportes')).flush(hal('reportes', REPORTES()));
      (await siguiente('GET', '/api/sanciones')).flush(hal('sanciones', SANCIONES()));

      expect((await promesa).ok).toBeTrue();
      expect(moderacion.cantidadPendientes()).toBe(2);
      expect(moderacion.sanciones().length).toBe(3);
    });

    it('devuelve el error si falla alguna carga', async () => {
      iniciarSesionComo('ADMIN');
      const promesa = moderacion.recargar();
      fallar(await siguiente('GET', '/api/normas'), 500, 'Error interno');
      (await siguiente('GET', '/api/reportes')).flush(hal('reportes', []));
      (await siguiente('GET', '/api/sanciones')).flush(hal('sanciones', []));

      expect(await promesa).toEqual({ ok: false, mensaje: 'Error interno.' });
    });
  });

  describe('cargarPanel', () => {
    it('solo lo abre el equipo de moderación', async () => {
      iniciarSesionComo('USUARIO');
      expect(await moderacion.cargarPanel()).toEqual({
        ok: false,
        mensaje: 'Solo el equipo de moderación puede ver este panel.',
      });
    });

    it('pide reportes, sanciones, comentarios y cuentas', async () => {
      iniciarSesionComo('MODERADOR');
      const promesa = moderacion.cargarPanel();
      (await siguiente('GET', '/api/reportes')).flush(hal('reportes', REPORTES()));
      (await siguiente('GET', '/api/sanciones')).flush(hal('sanciones', SANCIONES()));
      (await siguiente('GET', '/api/comentarios')).flush(hal('comentarios', COMENTARIOS()));
      (await siguiente('GET', '/api/usuarios')).flush(hal('usuarios', USUARIOS_DTO()));

      expect(await promesa).toEqual({ ok: true, mensaje: 'Panel actualizado.', dato: undefined });
      expect(moderacion.usuarios().length).toBe(5);
      expect(moderacion.comentariosBaneados().map((c) => c.id)).toEqual([12]);
      expect(moderacion.reportesPendientes().length).toBe(2);
    });

    it('devuelve el error si falla alguna carga', async () => {
      iniciarSesionComo('ADMIN');
      const promesa = moderacion.cargarPanel();
      (await siguiente('GET', '/api/reportes')).flush(hal('reportes', []));
      (await siguiente('GET', '/api/sanciones')).flush(hal('sanciones', []));
      (await siguiente('GET', '/api/comentarios')).flush(hal('comentarios', []));
      fallar(await siguiente('GET', '/api/usuarios'), 403, 'Acceso denegado');

      expect(await promesa).toEqual({ ok: false, mensaje: 'Acceso denegado.' });
    });
  });

  describe('cargarMisReportes', () => {
    it('pide iniciar sesión', async () => {
      expect(await moderacion.cargarMisReportes()).toEqual({ ok: false, mensaje: 'Debes iniciar sesión.' });
    });

    it('un USUARIO pide sus reportes y los comentarios', async () => {
      iniciarSesionComo('camila');
      const promesa = moderacion.cargarMisReportes();
      (await siguiente('GET', '/api/reportes/mios')).flush(hal('reportes', [reporteDto(2, { tipoContenido: 'COMENTARIO', contenidoId: 10 })]));
      (await siguiente('GET', '/api/comentarios')).flush(hal('comentarios', COMENTARIOS()));

      expect(await promesa).toEqual({ ok: true, mensaje: 'Reportes actualizados.', dato: undefined });
      expect(moderacion.misReportes()[0].extracto).toBe('Comentario 10 del tema 1');
    });

    it('un MODERADOR usa la lista completa de reportes', async () => {
      iniciarSesionComo('MODERADOR');
      const promesa = moderacion.cargarMisReportes();
      (await siguiente('GET', '/api/reportes')).flush(hal('reportes', []));
      (await siguiente('GET', '/api/comentarios')).flush(hal('comentarios', []));
      expect((await promesa).ok).toBeTrue();
    });

    it('devuelve el error del backend', async () => {
      iniciarSesionComo('camila');
      const promesa = moderacion.cargarMisReportes();
      (await siguiente('GET', '/api/reportes/mios')).error(new ProgressEvent('error'));
      (await siguiente('GET', '/api/comentarios')).flush(hal('comentarios', []));

      const r = await promesa;
      expect(r.ok).toBeFalse();
      expect(r.mensaje).toContain('No hay conexión');
    });
  });

  describe('yaReportado', () => {
    beforeEach(async () => {
      await sembrarReportes();
    });

    it('sin sesión siempre es false', () => {
      expect(moderacion.yaReportado('TEMA', 2)).toBeFalse();
    });

    it('solo cuenta los reportes pendientes de la persona con sesión', () => {
      iniciarSesionComo('camila');
      expect(moderacion.yaReportado('TEMA', 2)).toBeTrue();
      expect(moderacion.yaReportado('COMENTARIO', 10)).toBeTrue();
      expect(moderacion.yaReportado('TEMA', 7)).toBeFalse();
      expect(moderacion.yaReportado('COMENTARIO', 2)).toBeFalse();

      iniciarSesionComo('matias');
      expect(moderacion.yaReportado('TEMA', 2)).toBeFalse();
    });
  });

  describe('reportar', () => {
    const datos = (cambios: Partial<DatosReporte> = {}): DatosReporte => ({
      tipoContenido: 'TEMA',
      contenidoId: 4,
      normaId: 1,
      motivo: '  Insulta a otros usuarios en el tema  ',
      ...cambios,
    });

    beforeEach(async () => {
      await sembrarTodo();
    });

    it('pide iniciar sesión', async () => {
      expect(await moderacion.reportar(datos())).toEqual({ ok: false, mensaje: 'Debes iniciar sesión para reportar.' });
    });

    it('exige una norma que exista', async () => {
      iniciarSesionComo('camila');
      expect((await moderacion.reportar(datos({ normaId: 99 }))).mensaje).toBe('Elige la norma que se infringe.');
    });

    it('no acepta una norma desactivada', async () => {
      iniciarSesionComo('camila');
      expect(await moderacion.reportar(datos({ normaId: 3 }))).toEqual({
        ok: false,
        mensaje: 'Elige la norma que se infringe.',
      });
    });

    it('no se reporta el propio tema ni el propio comentario', async () => {
      iniciarSesionComo('camila');
      expect((await moderacion.reportar(datos({ contenidoId: 1 }))).mensaje).toBe('No puedes reportar tu propio contenido.');
      expect((await moderacion.reportar(datos({ tipoContenido: 'COMENTARIO', contenidoId: 11 }))).mensaje).toBe(
        'No puedes reportar tu propio contenido.',
      );
    });

    it('no se reporta dos veces lo mismo mientras está pendiente', async () => {
      iniciarSesionComo('camila');
      expect((await moderacion.reportar(datos({ contenidoId: 2 }))).mensaje).toBe(
        'Ya reportaste este contenido. El equipo de moderación lo está revisando.',
      );
    });

    it('envía el reporte y lo agrega a misReportes', async () => {
      iniciarSesionComo('camila');
      const promesa = moderacion.reportar(datos({ normaId: '1' as unknown as number }));
      const req = await siguiente('POST', '/api/reportes');
      expect(req.request.body).toEqual({
        tipoContenido: 'TEMA',
        contenidoId: 4,
        normaId: 1,
        motivo: 'Insulta a otros usuarios en el tema',
      });
      req.flush(reporteDto(6, { contenidoId: 4, normaId: 1, norma: 'N1 Respeto', motivo: 'Insulta a otros usuarios en el tema' }));
      const r = await promesa;

      expect(r.ok).toBeTrue();
      expect(r.mensaje).toBe('Gracias. Tu reporte llegó al equipo de moderación.');
      expect(r.dato).toEqual(jasmine.objectContaining({ id: 6, reportanteId: 3, reportante: 'camila.diaz', resolucion: null }));
      expect(moderacion.yaReportado('TEMA', 4)).toBeTrue();
      expect(idsReportes(moderacion.misReportes())[0]).toBe(6);
    });

    it('reporta un comentario aunque no esté en la caché', async () => {
      iniciarSesionComo('matias');
      const promesa = moderacion.reportar(datos({ tipoContenido: 'COMENTARIO', contenidoId: 50 }));
      (await siguiente('POST', '/api/reportes')).flush(
        reporteDto(6, { tipoContenido: 'COMENTARIO', contenidoId: 50, usuarioId: 4, reportadoPor: 'matias.soto' }),
      );
      expect((await promesa).ok).toBeTrue();
    });

    it('devuelve el error del backend', async () => {
      iniciarSesionComo('camila');
      const promesa = moderacion.reportar(datos());
      fallar(await siguiente('POST', '/api/reportes'), 409, 'Ya existe un reporte pendiente tuyo sobre este contenido');

      expect(await promesa).toEqual({ ok: false, mensaje: 'Ya existe un reporte pendiente tuyo sobre este contenido.' });
      expect(moderacion.yaReportado('TEMA', 4)).toBeFalse();
    });
  });

  describe('retirarReporte', () => {
    beforeEach(async () => {
      await sembrarReportes();
    });

    it('sin sesión el reporte no es tuyo', async () => {
      expect(await moderacion.retirarReporte(1)).toEqual({ ok: false, mensaje: 'Ese reporte no es tuyo.' });
    });

    it('un reporte inexistente o ajeno no es tuyo', async () => {
      iniciarSesionComo('camila');
      expect((await moderacion.retirarReporte(99)).mensaje).toBe('Ese reporte no es tuyo.');
      expect((await moderacion.retirarReporte(4)).mensaje).toBe('Ese reporte no es tuyo.');
    });

    it('solo se retira mientras está pendiente', async () => {
      iniciarSesionComo('camila');
      expect((await moderacion.retirarReporte(3)).mensaje).toBe('Solo puedes retirar un reporte mientras está pendiente.');
    });

    it('elimina el reporte y lo saca de la caché', async () => {
      iniciarSesionComo('camila');
      const promesa = moderacion.retirarReporte(1);
      (await siguiente('DELETE', '/api/reportes/1')).flush(null);

      expect(await promesa).toEqual({ ok: true, mensaje: 'Retiraste el reporte.', dato: undefined });
      expect(moderacion.yaReportado('TEMA', 2)).toBeFalse();
      expect(idsReportes(moderacion.reportesPendientes())).toEqual([2]);
    });

    it('devuelve el error del backend', async () => {
      iniciarSesionComo('camila');
      const promesa = moderacion.retirarReporte(1);
      fallar(await siguiente('DELETE', '/api/reportes/1'), 409, 'El reporte ya fue revisado');

      expect(await promesa).toEqual({ ok: false, mensaje: 'El reporte ya fue revisado.' });
      expect(moderacion.yaReportado('TEMA', 2)).toBeTrue();
    });
  });

  describe('corregirSancion', () => {
    const MOTIVO = '  Venta de cuentas robadas, prohibida por N2  ';

    beforeEach(async () => {
      await sembrarSanciones();
    });

    it('solo un administrador la corrige', async () => {
      iniciarSesionComo('MODERADOR');
      expect(await moderacion.corregirSancion(1, MOTIVO)).toEqual({
        ok: false,
        mensaje: 'Solo un administrador puede corregir sanciones.',
      });
    });

    it('el motivo debe tener entre 10 y 300 caracteres sin contar espacios de los bordes', async () => {
      iniciarSesionComo('ADMIN');
      const mensaje = 'El motivo debe tener entre 10 y 300 caracteres.';
      expect((await moderacion.corregirSancion(1, '   corto   ')).mensaje).toBe(mensaje);
      expect((await moderacion.corregirSancion(1, 'x'.repeat(301))).mensaje).toBe(mensaje);
    });

    it('avisa si la sanción no existe', async () => {
      iniciarSesionComo('ADMIN');
      expect((await moderacion.corregirSancion(99, MOTIVO)).mensaje).toBe('La sanción no existe.');
    });

    it('envía el motivo limpio con la misma norma', async () => {
      iniciarSesionComo('ADMIN');
      const promesa = moderacion.corregirSancion(1, MOTIVO);
      const req = await siguiente('PUT', '/api/sanciones/1');
      expect(req.request.body).toEqual({ motivo: MOTIVO.trim(), normaId: 2 });
      req.flush(sancionDto(1, { motivo: MOTIVO.trim() }));

      expect(await promesa).toEqual({ ok: true, mensaje: 'Corregiste el motivo de la sanción.', dato: undefined });
      expect(moderacion.sanciones().find((s) => s.sancion.id === 1)?.sancion.motivo).toBe(MOTIVO.trim());
    });

    it('una restauración se corrige con la norma en null', async () => {
      iniciarSesionComo('ADMIN');
      const promesa = moderacion.corregirSancion(2, MOTIVO);
      const req = await siguiente('PUT', '/api/sanciones/2');
      expect(req.request.body).toEqual({ motivo: MOTIVO.trim(), normaId: null });
      req.flush(SANCIONES()[1]);
      expect((await promesa).ok).toBeTrue();
    });

    it('devuelve el error del backend', async () => {
      iniciarSesionComo('ADMIN');
      const promesa = moderacion.corregirSancion(1, MOTIVO);
      fallar(await siguiente('PUT', '/api/sanciones/1'), 404, 'Sanción no encontrada');
      expect(await promesa).toEqual({ ok: false, mensaje: 'Sanción no encontrada.' });
    });
  });

  describe('eliminarSancion', () => {
    beforeEach(async () => {
      await sembrarSanciones();
    });

    it('solo un administrador la borra', async () => {
      iniciarSesionComo('MODERADOR');
      expect((await moderacion.eliminarSancion(1)).mensaje).toBe('Solo un administrador puede borrar sanciones del historial.');
    });

    it('avisa si la sanción no existe', async () => {
      iniciarSesionComo('ADMIN');
      expect(await moderacion.eliminarSancion(99)).toEqual({ ok: false, mensaje: 'La sanción no existe.' });
    });

    it('la saca del historial', async () => {
      iniciarSesionComo('ADMIN');
      const promesa = moderacion.eliminarSancion(1);
      (await siguiente('DELETE', '/api/sanciones/1')).flush(null);

      expect((await promesa).mensaje).toBe('La sanción salió del historial. El contenido queda como estaba.');
      expect(moderacion.sanciones().map((s) => s.sancion.id)).toEqual([3, 2]);
    });

    it('devuelve el error del backend', async () => {
      iniciarSesionComo('ADMIN');
      const promesa = moderacion.eliminarSancion(1);
      fallar(await siguiente('DELETE', '/api/sanciones/1'), 500, 'Error interno');

      expect(await promesa).toEqual({ ok: false, mensaje: 'Error interno.' });
      expect(moderacion.sanciones().length).toBe(3);
    });
  });

  describe('banear', () => {
    const datos = { normaId: 2, motivo: '  Publicidad repetida en varios temas  ' };

    beforeEach(async () => {
      await sembrarTodo();
    });

    it('solo el equipo de moderación banea', async () => {
      iniciarSesionComo('USUARIO');
      expect(await moderacion.banear('TEMA', 4, datos)).toEqual({
        ok: false,
        mensaje: 'Solo el equipo de moderación puede banear contenido.',
      });
    });

    it('exige una norma activa que exista', async () => {
      iniciarSesionComo('MODERADOR');
      const mensaje = 'Elige la norma que se infringe.';
      expect((await moderacion.banear('TEMA', 4, { ...datos, normaId: null })).mensaje).toBe(mensaje);
      expect((await moderacion.banear('TEMA', 4, { ...datos, normaId: 99 })).mensaje).toBe(mensaje);
      expect((await moderacion.banear('TEMA', 4, { ...datos, normaId: 3 })).mensaje).toBe(mensaje);
    });

    it('revisa que el tema exista y no esté baneado', async () => {
      iniciarSesionComo('MODERADOR');
      expect((await moderacion.banear('TEMA', 99, datos)).mensaje).toBe('El tema no existe.');
      expect((await moderacion.banear('TEMA', 7, datos)).mensaje).toBe('El tema ya está baneado.');
    });

    it('revisa que el comentario exista y no esté baneado', async () => {
      iniciarSesionComo('MODERADOR');
      expect((await moderacion.banear('COMENTARIO', 99, datos)).mensaje).toBe('El comentario no existe.');
      expect((await moderacion.banear('COMENTARIO', 12, datos)).mensaje).toBe('El comentario ya está baneado.');
    });

    it('registra la sanción, marca el tema y vuelve a pedir los reportes', async () => {
      iniciarSesionComo('MODERADOR');
      const promesa = moderacion.banear('TEMA', 4, datos);
      const req = await siguiente('POST', '/api/sanciones');
      expect(req.request.body).toEqual({
        tipoContenido: 'TEMA',
        contenidoId: 4,
        accion: 'BANEAR',
        normaId: 2,
        motivo: 'Publicidad repetida en varios temas',
        reporteId: null,
      });
      req.flush(sancionDto(4, { contenidoId: 4 }));
      (await siguiente('GET', '/api/reportes')).flush(hal('reportes', REPORTES()));

      expect(await promesa).toEqual({ ok: true, mensaje: 'El tema quedó baneado.', dato: undefined });
      expect(TestBed.inject(TemaRepository).buscarPorId(4)?.estado).toBe('BANEADO');
      expect(moderacion.temasBaneados().map((t) => t.id)).toEqual([4, 7]);
      expect(moderacion.sanciones()[0].sancion.id).toBe(4);
    });

    it('banea un comentario y lo deja marcado en la caché', async () => {
      iniciarSesionComo('ADMIN');
      const promesa = moderacion.banear('COMENTARIO', 10, { normaId: '1' as unknown as number, motivo: 'Insultos' });
      const req = await siguiente('POST', '/api/sanciones');
      expect(req.request.body.normaId).toBe(1);
      req.flush(sancionDto(4, { tipoContenido: 'COMENTARIO', contenidoId: 10, normaId: 1 }));
      (await siguiente('GET', '/api/reportes')).flush(
        hal('reportes', REPORTES().map((r) => (r.id === 2 ? { ...r, estado: 'RESUELTO', fechaResolucion: '2026-11-30T10:00:00' } : r))),
      );

      expect((await promesa).mensaje).toBe('El comentario quedó baneado.');
      expect(moderacion.comentariosBaneados().map((c) => c.id)).toEqual([10, 12]);
      expect(idsReportes(moderacion.reportesPendientes())).toEqual([1]);
    });

    it('si el backend rechaza la sanción no cambia nada ni pide reportes', async () => {
      iniciarSesionComo('MODERADOR');
      const promesa = moderacion.banear('TEMA', 4, datos);
      fallar(await siguiente('POST', '/api/sanciones'), 502, 'ms-foro no respondió');

      expect(await promesa).toEqual({ ok: false, mensaje: 'ms-foro no respondió.' });
      expect(TestBed.inject(TemaRepository).buscarPorId(4)?.estado).toBe('ABIERTO');
      http.expectNone('/api/reportes');
    });

    it('si falla la recarga de reportes el baneo igual queda informado', async () => {
      iniciarSesionComo('MODERADOR');
      const promesa = moderacion.banear('TEMA', 4, datos);
      (await siguiente('POST', '/api/sanciones')).flush(sancionDto(4, { contenidoId: 4 }));
      fallar(await siguiente('GET', '/api/reportes'), 500, 'Error interno');

      expect((await promesa).ok).toBeTrue();
      expect(moderacion.temasBaneados().map((t) => t.id)).toContain(4);
      expect(moderacion.reportesPendientes().length).toBe(2);
    });
  });

  describe('sancionarReporte', () => {
    beforeEach(async () => {
      await sembrarTodo();
    });

    it('un reporte inexistente o cerrado ya fue atendido', async () => {
      iniciarSesionComo('MODERADOR');
      const datos = { normaId: 2, motivo: 'Publicidad repetida' };
      expect(await moderacion.sancionarReporte(99, datos)).toEqual({ ok: false, mensaje: 'El reporte ya fue atendido.' });
      expect((await moderacion.sancionarReporte(3, datos)).mensaje).toBe('El reporte ya fue atendido.');
    });

    it('devuelve el error de banear sin cambiar el mensaje', async () => {
      iniciarSesionComo('USUARIO');
      const r = await moderacion.sancionarReporte(1, { normaId: 2, motivo: 'Publicidad repetida' });
      expect(r).toEqual({ ok: false, mensaje: 'Solo el equipo de moderación puede banear contenido.' });
    });

    it('banea el contenido del reporte enviando su id', async () => {
      iniciarSesionComo('MODERADOR');
      const promesa = moderacion.sancionarReporte(1, { normaId: 2, motivo: ' Publicidad repetida ' });
      const req = await siguiente('POST', '/api/sanciones');
      expect(req.request.body).toEqual({
        tipoContenido: 'TEMA',
        contenidoId: 2,
        accion: 'BANEAR',
        normaId: 2,
        motivo: 'Publicidad repetida',
        reporteId: 1,
      });
      req.flush(sancionDto(4, { contenidoId: 2, reporteId: 1 }));
      (await siguiente('GET', '/api/reportes')).flush(
        hal('reportes', REPORTES().map((r) => (r.id === 1 ? { ...r, estado: 'RESUELTO', fechaResolucion: '2026-11-30T10:00:00' } : r))),
      );

      expect(await promesa).toEqual({ ok: true, mensaje: 'Reporte resuelto: el contenido quedó baneado.', dato: undefined });
      expect(TestBed.inject(TemaRepository).buscarPorId(2)?.estado).toBe('BANEADO');
      expect(idsReportes(moderacion.reportesPendientes())).toEqual([2]);
      expect(idsReportes(moderacion.reportesCerrados())[0]).toBe(1);
    });
  });

  describe('descartarReporte', () => {
    beforeEach(async () => {
      await sembrarTodo();
    });

    it('solo el equipo de moderación atiende reportes', async () => {
      iniciarSesionComo('USUARIO');
      expect(await moderacion.descartarReporte(1, 'No es spam')).toEqual({
        ok: false,
        mensaje: 'Solo el equipo de moderación puede atender reportes.',
      });
    });

    it('un reporte inexistente o cerrado ya fue atendido', async () => {
      iniciarSesionComo('MODERADOR');
      expect((await moderacion.descartarReporte(99, 'x')).mensaje).toBe('El reporte ya fue atendido.');
      expect((await moderacion.descartarReporte(4, 'x')).mensaje).toBe('El reporte ya fue atendido.');
    });

    it('lo cierra como DESCARTADO con la observación escrita', async () => {
      iniciarSesionComo('MODERADOR');
      const promesa = moderacion.descartarReporte(1, '  No es spam, es una recomendación  ');
      const req = await siguiente('PUT', '/api/reportes/1');
      expect(req.request.body).toEqual({ estado: 'DESCARTADO', observacion: 'No es spam, es una recomendación' });
      req.flush(
        reporteDto(1, {
          estado: 'DESCARTADO',
          observacion: 'No es spam, es una recomendación',
          resueltoPor: 'moderador',
          fechaResolucion: '2026-11-30T10:00:00',
        }),
      );

      expect(await promesa).toEqual({ ok: true, mensaje: 'Reporte descartado. El contenido sigue publicado.', dato: undefined });
      const [primero] = moderacion.reportesCerrados();
      expect(primero.reporte.id).toBe(1);
      expect(primero.reporte.resolucion).toBe('No es spam, es una recomendación');
      expect(TestBed.inject(TemaRepository).buscarPorId(2)?.estado).toBe('ABIERTO');
    });

    it('sin observación usa un texto por defecto', async () => {
      iniciarSesionComo('ADMIN');
      const promesa = moderacion.descartarReporte(2, '   ');
      const req = await siguiente('PUT', '/api/reportes/2');
      expect(req.request.body).toEqual({ estado: 'DESCARTADO', observacion: 'El contenido no infringe las normas.' });
      req.flush(reporteDto(2, { estado: 'DESCARTADO', tipoContenido: 'COMENTARIO', contenidoId: 10 }));
      expect((await promesa).ok).toBeTrue();
    });

    it('devuelve el error del backend y el reporte sigue pendiente', async () => {
      iniciarSesionComo('MODERADOR');
      const promesa = moderacion.descartarReporte(1, 'No es spam');
      fallar(await siguiente('PUT', '/api/reportes/1'), 409, 'El reporte ya fue resuelto');

      expect(await promesa).toEqual({ ok: false, mensaje: 'El reporte ya fue resuelto.' });
      expect(idsReportes(moderacion.reportesPendientes())).toEqual([1, 2]);
    });
  });

  describe('restaurar', () => {
    beforeEach(async () => {
      await sembrarTodo();
    });

    it('solo el equipo de moderación restaura', async () => {
      iniciarSesionComo('USUARIO');
      expect(await moderacion.restaurar('TEMA', 7, 'Era un malentendido')).toEqual({
        ok: false,
        mensaje: 'Solo el equipo de moderación puede restaurar contenido.',
      });
    });

    it('revisa que el tema exista y esté baneado', async () => {
      iniciarSesionComo('MODERADOR');
      expect((await moderacion.restaurar('TEMA', 99, 'Era un malentendido')).mensaje).toBe('El tema no existe.');
      expect((await moderacion.restaurar('TEMA', 1, 'Era un malentendido')).mensaje).toBe('El tema no está baneado.');
    });

    it('revisa que el comentario exista y esté baneado', async () => {
      iniciarSesionComo('MODERADOR');
      expect((await moderacion.restaurar('COMENTARIO', 99, 'Era un malentendido')).mensaje).toBe('El comentario no existe.');
      expect((await moderacion.restaurar('COMENTARIO', 10, 'Era un malentendido')).mensaje).toBe(
        'El comentario no está baneado.',
      );
    });

    it('registra RESTAURAR sin norma y deja el tema abierto, sin pedir reportes', async () => {
      iniciarSesionComo('MODERADOR');
      const promesa = moderacion.restaurar('TEMA', 7, '  Era un malentendido  ');
      const req = await siguiente('POST', '/api/sanciones');
      expect(req.request.body).toEqual({
        tipoContenido: 'TEMA',
        contenidoId: 7,
        accion: 'RESTAURAR',
        normaId: null,
        motivo: 'Era un malentendido',
      });
      req.flush(sancionDto(4, { accion: 'RESTAURAR', normaId: null, norma: null }));

      expect(await promesa).toEqual({ ok: true, mensaje: 'El tema volvió a estar visible.', dato: undefined });
      expect(TestBed.inject(TemaRepository).buscarPorId(7)?.estado).toBe('ABIERTO');
      expect(moderacion.temasBaneados()).toEqual([]);
    });

    it('restaura un comentario baneado', async () => {
      iniciarSesionComo('ADMIN');
      const promesa = moderacion.restaurar('COMENTARIO', 12, 'Era un malentendido');
      (await siguiente('POST', '/api/sanciones')).flush(SANCIONES()[1]);

      expect((await promesa).mensaje).toBe('El comentario volvió a estar visible.');
      expect(moderacion.comentariosBaneados()).toEqual([]);
    });

    it('devuelve el error del backend y el tema sigue baneado', async () => {
      iniciarSesionComo('MODERADOR');
      const promesa = moderacion.restaurar('TEMA', 7, 'Era un malentendido');
      fallar(await siguiente('POST', '/api/sanciones'), 400, 'El motivo es obligatorio');

      expect(await promesa).toEqual({ ok: false, mensaje: 'El motivo es obligatorio.' });
      expect(TestBed.inject(TemaRepository).buscarPorId(7)?.estado).toBe('BANEADO');
    });
  });

  it('los computed reaccionan a la caché sin volver a pedir datos', async () => {
    await sembrarTemas([temaDto(1)]);
    iniciarSesionComo('MODERADOR');
    expect(moderacion.temasBaneados()).toEqual([]);
    TestBed.inject(TemaRepository).marcarEstado(1, 'BANEADO');
    expect(moderacion.temasBaneados().map((t) => t.id)).toEqual([1]);
  });
});
