import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { NORMAS_DTO, reporteDto, sancionDto } from '../../../testing/datos-prueba';
import { fallar, hal, peticionPendiente, responder } from '../../../testing/http-prueba';
import { DatosNormaApi, NormaRepository, ReporteRepository, SancionRepository } from './moderacion.repository';

const SIN_CONTENIDO = { status: 204, statusText: 'No Content' };

describe('Repositorios de ms-moderacion', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  describe('NormaRepository', () => {
    let repo: NormaRepository;
    const cargarNormas = () => responder(repo.cargar(), 'GET', '/api/normas', hal('normas', NORMAS_DTO()));
    const datos: DatosNormaApi = {
      codigo: 'N4',
      titulo: 'Sin datos personales',
      descripcion: 'No publiques datos de otras personas.',
      gravedad: 'ALTA',
      activa: true,
    };

    beforeEach(() => (repo = TestBed.inject(NormaRepository)));

    it('cargar pide GET /api/normas y guarda la lista', async () => {
      expect(await cargarNormas()).toEqual(NORMAS_DTO());
      expect(repo.todos()).toEqual(NORMAS_DTO());
      expect(repo.cargado()).toBeTrue();
    });

    it('cargar entiende la colección vacía', async () => {
      expect(await responder(repo.cargar(), 'GET', '/api/normas', {})).toEqual([]);
    });

    it('buscarPorTitulo compara sin mayúsculas ni espacios de más', async () => {
      await cargarNormas();
      expect(repo.buscarPorTitulo(' SIN SPAM ')?.codigo).toBe('N2');
      expect(repo.buscarPorTitulo('Otra')).toBeUndefined();
    });

    it('crear envía POST /api/normas y agrega la norma', async () => {
      await cargarNormas();
      const promesa = repo.crear(datos);

      const req = await peticionPendiente('POST', '/api/normas');
      expect(req.request.body).toEqual(datos);
      req.flush({ id: 4, ...datos });

      expect(await promesa).toEqual({ id: 4, ...datos });
      expect(repo.todos().length).toBe(4);
    });

    it('actualizar envía PUT /api/normas/{id} y la reemplaza en la caché', async () => {
      await cargarNormas();
      const cambios = { ...NORMAS_DTO()[2], activa: true };
      const { id, ...cuerpo } = cambios;
      const promesa = repo.actualizar(id, cuerpo);

      const req = await peticionPendiente('PUT', '/api/normas/3');
      expect(req.request.body).toEqual(cuerpo);
      req.flush(cambios);

      await promesa;
      expect(repo.buscarPorId(3)?.activa).toBeTrue();
      expect(repo.todos().length).toBe(3);
    });

    it('eliminar envía DELETE /api/normas/{id} y la saca de la caché', async () => {
      await cargarNormas();
      await responder(repo.eliminar(3), 'DELETE', '/api/normas/3', null, SIN_CONTENIDO);
      expect(repo.todos().map((n) => n.id)).toEqual([1, 2]);
    });

    it('si crear falla, la promesa se rechaza y la caché no cambia', async () => {
      await cargarNormas();
      const antes = repo.todos();
      const promesa = repo.crear({ ...datos, codigo: 'N1' });
      fallar(await peticionPendiente('POST', '/api/normas'), 409, 'Ya existe una norma con ese código');

      await expectAsync(promesa).toBeRejectedWith(jasmine.any(HttpErrorResponse));
      expect(repo.todos()).toBe(antes);
    });
  });

  describe('ReporteRepository', () => {
    let repo: ReporteRepository;

    beforeEach(() => (repo = TestBed.inject(ReporteRepository)));

    it('cargar(true) pide todos los reportes y los convierte al modelo del frontend', async () => {
      const resuelto = reporteDto(2, {
        tipoContenido: 'COMENTARIO',
        contenidoId: 5,
        estado: 'RESUELTO',
        resueltoPor: 'moderador',
        observacion: 'Se baneó el comentario',
        fechaResolucion: '2026-11-13T09:00:00',
      });

      const reportes = await responder(
        repo.cargar(true),
        'GET',
        '/api/reportes',
        hal('reportes', [reporteDto(1), resuelto]),
      );

      expect(reportes[0]).toEqual({
        id: 1,
        tipoContenido: 'TEMA',
        contenidoId: 2,
        normaId: 2,
        norma: 'N2 Sin spam',
        motivo: 'Publicidad repetida en varios temas',
        reportanteId: 3,
        reportante: 'camila.diaz',
        estado: 'PENDIENTE',
        fechaCreacion: '2026-11-11T10:00:00',
        fechaResolucion: null,
        resueltoPor: null,
        resolucion: null,
      });
      expect(reportes[1].resueltoPor).toBe('moderador');
      expect(reportes[1].resolucion).toBe('Se baneó el comentario');
      expect(reportes[1].fechaResolucion).toBe('2026-11-13T09:00:00');
      expect(repo.todos()).toEqual(reportes);
      expect(repo.cargado()).toBeTrue();
    });

    it('cargar(false) pide solo los reportes propios', async () => {
      const reportes = await responder(repo.cargar(false), 'GET', '/api/reportes/mios', {});
      expect(reportes).toEqual([]);
      expect(repo.cargado()).toBeTrue();
    });

    it('si cargar falla, la caché queda sin cargar', async () => {
      const promesa = repo.cargar(true);
      fallar(await peticionPendiente('GET', '/api/reportes'), 403, 'Acceso denegado');

      await expectAsync(promesa).toBeRejectedWith(jasmine.objectContaining({ status: 403 }));
      expect(repo.cargado()).toBeFalse();
    });

    it('deContenido filtra por tipo y id del contenido', async () => {
      await responder(
        repo.cargar(true),
        'GET',
        '/api/reportes',
        hal('reportes', [
          reporteDto(1),
          reporteDto(2, { contenidoId: 3 }),
          reporteDto(3, { tipoContenido: 'COMENTARIO', contenidoId: 2 }),
        ]),
      );

      expect(repo.deContenido('TEMA', 2).map((r) => r.id)).toEqual([1]);
      expect(repo.deContenido('COMENTARIO', 2).map((r) => r.id)).toEqual([3]);
      expect(repo.deContenido('COMENTARIO', 9)).toEqual([]);
    });

    it('crear envía POST /api/reportes y agrega el reporte convertido', async () => {
      const datos = {
        tipoContenido: 'TEMA' as const,
        contenidoId: 2,
        normaId: 2,
        motivo: 'Publicidad repetida en varios temas',
      };
      const promesa = repo.crear(datos);

      const req = await peticionPendiente('POST', '/api/reportes');
      expect(req.request.body).toEqual(datos);
      req.flush(reporteDto(4));

      const reporte = await promesa;
      expect(reporte.reportante).toBe('camila.diaz');
      expect(reporte.reportanteId).toBe(3);
      expect(repo.todos()).toEqual([reporte]);
    });

    it('resolver envía PUT /api/reportes/{id} con el estado y la observación', async () => {
      await responder(repo.cargar(true), 'GET', '/api/reportes', hal('reportes', [reporteDto(1)]));
      const promesa = repo.resolver(1, 'DESCARTADO', 'No infringe las normas');

      const req = await peticionPendiente('PUT', '/api/reportes/1');
      expect(req.request.body).toEqual({ estado: 'DESCARTADO', observacion: 'No infringe las normas' });
      req.flush(
        reporteDto(1, { estado: 'DESCARTADO', observacion: 'No infringe las normas', resueltoPor: 'moderador' }),
      );

      const reporte = await promesa;
      expect(reporte.estado).toBe('DESCARTADO');
      expect(repo.buscarPorId(1)?.resolucion).toBe('No infringe las normas');
      expect(repo.todos().length).toBe(1);
    });

    it('si resolver falla, el reporte queda pendiente', async () => {
      await responder(repo.cargar(true), 'GET', '/api/reportes', hal('reportes', [reporteDto(1)]));
      const promesa = repo.resolver(1, 'RESUELTO', 'Listo');
      fallar(await peticionPendiente('PUT', '/api/reportes/1'), 409, 'El reporte ya fue resuelto');

      await expectAsync(promesa).toBeRejected();
      expect(repo.buscarPorId(1)?.estado).toBe('PENDIENTE');
    });

    it('eliminar envía DELETE /api/reportes/{id} y lo saca de la caché', async () => {
      await responder(repo.cargar(true), 'GET', '/api/reportes', hal('reportes', [reporteDto(1), reporteDto(2)]));
      await responder(repo.eliminar(1), 'DELETE', '/api/reportes/1', null, SIN_CONTENIDO);
      expect(repo.todos().map((r) => r.id)).toEqual([2]);
    });
  });

  describe('SancionRepository', () => {
    let repo: SancionRepository;
    const cargarSanciones = () =>
      responder(
        repo.cargar(),
        'GET',
        '/api/sanciones',
        hal('sanciones', [sancionDto(1), sancionDto(2, { accion: 'RESTAURAR' })]),
      );

    beforeEach(() => (repo = TestBed.inject(SancionRepository)));

    it('cargar pide GET /api/sanciones y guarda el historial', async () => {
      const sanciones = await cargarSanciones();
      expect(sanciones.map((s) => s.accion)).toEqual(['BANEAR', 'RESTAURAR']);
      expect(repo.cargado()).toBeTrue();
    });

    it('registrar envía POST /api/sanciones y agrega la sanción', async () => {
      await cargarSanciones();
      const datos = {
        tipoContenido: 'COMENTARIO' as const,
        contenidoId: 4,
        accion: 'BANEAR' as const,
        normaId: 1,
        motivo: 'Insultos a otro usuario',
        reporteId: 3,
      };
      const promesa = repo.registrar(datos);

      const req = await peticionPendiente('POST', '/api/sanciones');
      expect(req.request.body).toEqual(datos);
      req.flush(sancionDto(3, { ...datos, norma: 'N1 Respeto' }));

      expect((await promesa).id).toBe(3);
      expect(repo.todos().length).toBe(3);
    });

    it('si registrar falla, el historial no cambia', async () => {
      await cargarSanciones();
      const antes = repo.todos();
      const promesa = repo.registrar({
        tipoContenido: 'TEMA',
        contenidoId: 99,
        accion: 'BANEAR',
        normaId: null,
        motivo: 'No existe',
      });
      fallar(await peticionPendiente('POST', '/api/sanciones'), 404, 'El tema no existe');

      await expectAsync(promesa).toBeRejectedWith(jasmine.any(HttpErrorResponse));
      expect(repo.todos()).toBe(antes);
    });

    it('actualizar envía PUT /api/sanciones/{id} con motivo y norma', async () => {
      await cargarSanciones();
      const promesa = repo.actualizar(1, 'Motivo corregido', null);

      const req = await peticionPendiente('PUT', '/api/sanciones/1');
      expect(req.request.body).toEqual({ motivo: 'Motivo corregido', normaId: null });
      req.flush(sancionDto(1, { motivo: 'Motivo corregido', normaId: null, norma: null }));

      await promesa;
      expect(repo.buscarPorId(1)?.motivo).toBe('Motivo corregido');
      expect(repo.buscarPorId(1)?.norma).toBeNull();
    });

    it('eliminar envía DELETE /api/sanciones/{id} y la saca de la caché', async () => {
      await cargarSanciones();
      await responder(repo.eliminar(2), 'DELETE', '/api/sanciones/2', null, SIN_CONTENIDO);
      expect(repo.todos().map((s) => s.id)).toEqual([1]);
    });
  });
});
