import { Injectable, computed, inject } from '@angular/core';
import { mensajeDeError } from '../api/api';
import { DatosReporte, DatosSancion, Norma, Reporte, Sancion, TipoContenido } from '../models/moderacion.model';
import { Comentario, Tema } from '../models/foro.model';
import { Resultado, exito, fallo } from '../models/resultado.model';
import { ComentarioRepository, TemaRepository } from '../repositories/foro.repository';
import { NormaRepository, ReporteRepository, SancionRepository } from '../repositories/moderacion.repository';
import { UsuarioRepository } from '../repositories/usuario.repository';
import { AuthFacade } from './auth.facade';
import { LIMITES } from '../validators/agora.validators';

/** Reporte con el contenido y la norma ya resueltos, listo para la vista. */
export interface ReporteDetallado {
  reporte: Reporte;
  norma: Norma | undefined;
  tema: Tema | undefined;
  comentario: Comentario | undefined;
  /** Texto corto del contenido reportado. */
  extracto: string;
  /** Id del tema donde está el contenido, para enlazarlo. */
  temaId: number | null;
}

/** Sanción con la norma y el contenido resueltos, para el historial. */
export interface SancionDetallada {
  sancion: Sancion;
  norma: Norma | undefined;
  extracto: string;
  temaId: number | null;
}

/**
 * Patrón Facade: todo lo que hace el equipo de moderación pasa por aquí
 * (reportes, baneos, restauraciones y el historial de sanciones). Por dentro
 * coordina seis repositorios y dos microservicios (ms-moderacion y ms-foro);
 * los componentes solo ven métodos con nombres del negocio, como reportar() o
 * banear().
 *
 * Patrón Observer: reportesPendientes, contenidoBaneado y sanciones son
 * computed que observan los repositorios. El contador de reportes de la barra
 * de navegación y el panel de moderación se actualizan solos cuando un
 * usuario reporta o un moderador resuelve.
 */
@Injectable({ providedIn: 'root' })
export class ModeracionFacade {
  private readonly auth = inject(AuthFacade);
  private readonly normasRepo = inject(NormaRepository);
  private readonly reportesRepo = inject(ReporteRepository);
  private readonly sancionesRepo = inject(SancionRepository);
  private readonly temasRepo = inject(TemaRepository);
  private readonly comentariosRepo = inject(ComentarioRepository);
  private readonly usuariosRepo = inject(UsuarioRepository);

  readonly normas = computed(() => [...this.normasRepo.todos()].sort((a, b) => a.id - b.id));

  /** Normas que se pueden citar al reportar o banear. */
  readonly normasActivas = computed(() => this.normas().filter((n) => n.activa));

  readonly reportesPendientes = computed(() =>
    this.reportesRepo
      .todos()
      .filter((r) => r.estado === 'PENDIENTE')
      .sort((a, b) => a.fechaCreacion.localeCompare(b.fechaCreacion))
      .map((r) => this.detallar(r)),
  );

  readonly reportesCerrados = computed(() =>
    this.reportesRepo
      .todos()
      .filter((r) => r.estado !== 'PENDIENTE')
      .sort((a, b) => (b.fechaResolucion ?? '').localeCompare(a.fechaResolucion ?? ''))
      .map((r) => this.detallar(r)),
  );

  readonly cantidadPendientes = computed(() => (this.auth.esModerador() ? this.reportesPendientes().length : 0));

  /** Reportes que envió la persona con sesión, los más recientes primero. */
  readonly misReportes = computed(() => {
    const usuario = this.auth.usuarioActual();
    if (!usuario) {
      return [];
    }
    return this.reportesRepo
      .todos()
      .filter((r) => r.reportanteId === usuario.id)
      .sort((a, b) => b.fechaCreacion.localeCompare(a.fechaCreacion))
      .map((r) => this.detallar(r));
  });

  readonly temasBaneados = computed(() => this.temasRepo.todos().filter((t) => t.estado === 'BANEADO'));

  readonly comentariosBaneados = computed(() => this.comentariosRepo.todos().filter((c) => c.baneado));

  /** Todos los temas, para la tabla de contenido del panel. */
  readonly todosLosTemas = computed(() =>
    [...this.temasRepo.todos()].sort((a, b) => b.fechaCreacion.localeCompare(a.fechaCreacion)),
  );

  readonly sanciones = computed<SancionDetallada[]>(() =>
    [...this.sancionesRepo.todos()]
      .sort((a, b) => b.fecha.localeCompare(a.fecha))
      .map((s) => {
        const { extracto, temaId } = this.describirContenido(s.tipoContenido, s.contenidoId);
        return {
          sancion: s,
          norma: s.normaId ? this.normasRepo.buscarPorId(s.normaId) : undefined,
          extracto,
          temaId,
        };
      }),
  );

  /** Lista de usuarios de solo lectura para el moderador. */
  readonly usuarios = computed(() => this.usuariosRepo.todos());

  /**
   * Pide normas y, según el rol, reportes y sanciones. Se llama al abrir la
   * aplicación y cada vez que cambia el rol de la sesión.
   */
  async recargar(): Promise<Resultado> {
    try {
      const cargas: Promise<unknown>[] = [this.normasRepo.cargar()];
      if (this.auth.estaAutenticado()) {
        cargas.push(this.reportesRepo.cargar(this.auth.esModerador()));
      } else {
        this.reportesRepo.vaciar();
      }
      if (this.auth.esModerador()) {
        cargas.push(this.sancionesRepo.cargar());
      } else {
        this.sancionesRepo.vaciar();
      }
      await Promise.all(cargas);
      return exito('Datos de moderación actualizados.');
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  /**
   * Datos del panel de moderación: reportes, sanciones, todos los comentarios
   * (para mostrar el texto de lo reportado y los baneados) y las cuentas.
   */
  async cargarPanel(): Promise<Resultado> {
    if (!this.auth.esModerador()) {
      return fallo('Solo el equipo de moderación puede ver este panel.');
    }
    try {
      await Promise.all([
        this.reportesRepo.cargar(true),
        this.sancionesRepo.cargar(),
        this.comentariosRepo.cargar(),
        this.usuariosRepo.cargar(),
      ]);
      return exito('Panel actualizado.');
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  /** Datos de "Mis reportes": los reportes propios y los comentarios, para mostrar qué se reportó. */
  async cargarMisReportes(): Promise<Resultado> {
    if (!this.auth.estaAutenticado()) {
      return fallo('Debes iniciar sesión.');
    }
    try {
      await Promise.all([this.reportesRepo.cargar(this.auth.esModerador()), this.comentariosRepo.cargar()]);
      return exito('Reportes actualizados.');
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  normaPorId(id: number | null): Norma | undefined {
    return id ? this.normasRepo.buscarPorId(id) : undefined;
  }

  /** true si el usuario actual ya tiene un reporte pendiente sobre ese contenido. */
  yaReportado(tipo: TipoContenido, contenidoId: number): boolean {
    const usuario = this.auth.usuarioActual();
    return (
      !!usuario &&
      this.reportesRepo
        .deContenido(tipo, contenidoId)
        .some((r) => r.reportanteId === usuario.id && r.estado === 'PENDIENTE')
    );
  }

  async reportar(datos: DatosReporte): Promise<Resultado<Reporte>> {
    const usuario = this.auth.usuarioActual();
    if (!usuario) {
      return fallo('Debes iniciar sesión para reportar.');
    }
    if (!this.normasRepo.buscarPorId(Number(datos.normaId))?.activa) {
      return fallo('Elige la norma que se infringe.');
    }
    const contenido =
      datos.tipoContenido === 'TEMA'
        ? this.temasRepo.buscarPorId(datos.contenidoId)
        : this.comentariosRepo.buscarPorId(datos.contenidoId);
    if (contenido && contenido.usuarioId === usuario.id) {
      return fallo('No puedes reportar tu propio contenido.');
    }
    if (this.yaReportado(datos.tipoContenido, datos.contenidoId)) {
      return fallo('Ya reportaste este contenido. El equipo de moderación lo está revisando.');
    }
    try {
      const reporte = await this.reportesRepo.crear({
        tipoContenido: datos.tipoContenido,
        contenidoId: datos.contenidoId,
        normaId: Number(datos.normaId),
        motivo: datos.motivo.trim(),
      });
      return exito('Gracias. Tu reporte llegó al equipo de moderación.', reporte);
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  /** El autor retira su reporte mientras nadie lo revisa. */
  async retirarReporte(reporteId: number): Promise<Resultado> {
    const usuario = this.auth.usuarioActual();
    const reporte = this.reportesRepo.buscarPorId(reporteId);
    if (!usuario || !reporte || reporte.reportanteId !== usuario.id) {
      return fallo('Ese reporte no es tuyo.');
    }
    if (reporte.estado !== 'PENDIENTE') {
      return fallo('Solo puedes retirar un reporte mientras está pendiente.');
    }
    try {
      await this.reportesRepo.eliminar(reporteId);
      return exito('Retiraste el reporte.');
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  /** Solo ADMIN: corrige el motivo de una sanción. La acción ya hecha no cambia. */
  async corregirSancion(sancionId: number, motivo: string): Promise<Resultado> {
    if (!this.auth.esAdmin()) {
      return fallo('Solo un administrador puede corregir sanciones.');
    }
    const texto = motivo.trim();
    if (texto.length < LIMITES.motivo.min || texto.length > LIMITES.motivo.max) {
      return fallo(`El motivo debe tener entre ${LIMITES.motivo.min} y ${LIMITES.motivo.max} caracteres.`);
    }
    const sancion = this.sancionesRepo.buscarPorId(sancionId);
    if (!sancion) {
      return fallo('La sanción no existe.');
    }
    try {
      await this.sancionesRepo.actualizar(sancionId, texto, sancion.normaId);
      return exito('Corregiste el motivo de la sanción.');
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  /** Solo ADMIN: borra un registro del historial. No deshace el baneo ni la restauración. */
  async eliminarSancion(sancionId: number): Promise<Resultado> {
    if (!this.auth.esAdmin()) {
      return fallo('Solo un administrador puede borrar sanciones del historial.');
    }
    if (!this.sancionesRepo.buscarPorId(sancionId)) {
      return fallo('La sanción no existe.');
    }
    try {
      await this.sancionesRepo.eliminar(sancionId);
      return exito('La sanción salió del historial. El contenido queda como estaba.');
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  /** Banea el contenido reportado; ms-moderacion marca como resueltos todos sus reportes pendientes. */
  async sancionarReporte(reporteId: number, datos: DatosSancion): Promise<Resultado> {
    const reporte = this.reportesRepo.buscarPorId(reporteId);
    if (!reporte || reporte.estado !== 'PENDIENTE') {
      return fallo('El reporte ya fue atendido.');
    }
    const resultado = await this.banear(reporte.tipoContenido, reporte.contenidoId, datos, reporteId);
    if (!resultado.ok) {
      return resultado;
    }
    return exito('Reporte resuelto: el contenido quedó baneado.');
  }

  async descartarReporte(reporteId: number, resolucion: string): Promise<Resultado> {
    const reporte = this.reportesRepo.buscarPorId(reporteId);
    if (!this.auth.esModerador()) {
      return fallo('Solo el equipo de moderación puede atender reportes.');
    }
    if (!reporte || reporte.estado !== 'PENDIENTE') {
      return fallo('El reporte ya fue atendido.');
    }
    try {
      await this.reportesRepo.resolver(
        reporteId,
        'DESCARTADO',
        resolucion.trim() || 'El contenido no infringe las normas.',
      );
      return exito('Reporte descartado. El contenido sigue publicado.');
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  /**
   * Registra la sanción BANEAR en ms-moderacion. Ese microservicio llama a
   * ms-foro para banear el contenido y cierra los reportes pendientes; aquí
   * solo se reflejan esos cambios en las cachés.
   */
  async banear(
    tipo: TipoContenido,
    contenidoId: number,
    datos: DatosSancion,
    reporteId: number | null = null,
  ): Promise<Resultado> {
    if (!this.auth.esModerador()) {
      return fallo('Solo el equipo de moderación puede banear contenido.');
    }
    if (!datos.normaId || !this.normasRepo.buscarPorId(Number(datos.normaId))?.activa) {
      return fallo('Elige la norma que se infringe.');
    }
    const error = this.validarEstado(tipo, contenidoId, true);
    if (error) {
      return fallo(error);
    }
    try {
      await this.sancionesRepo.registrar({
        tipoContenido: tipo,
        contenidoId,
        accion: 'BANEAR',
        normaId: Number(datos.normaId),
        motivo: datos.motivo.trim(),
        reporteId,
      });
    } catch (e) {
      return fallo(mensajeDeError(e));
    }
    this.reflejarBaneo(tipo, contenidoId, true);
    await this.recargarReportes();
    return exito(tipo === 'TEMA' ? 'El tema quedó baneado.' : 'El comentario quedó baneado.');
  }

  async restaurar(tipo: TipoContenido, contenidoId: number, motivo: string): Promise<Resultado> {
    if (!this.auth.esModerador()) {
      return fallo('Solo el equipo de moderación puede restaurar contenido.');
    }
    const error = this.validarEstado(tipo, contenidoId, false);
    if (error) {
      return fallo(error);
    }
    try {
      await this.sancionesRepo.registrar({
        tipoContenido: tipo,
        contenidoId,
        accion: 'RESTAURAR',
        normaId: null,
        motivo: motivo.trim(),
      });
    } catch (e) {
      return fallo(mensajeDeError(e));
    }
    this.reflejarBaneo(tipo, contenidoId, false);
    return exito(tipo === 'TEMA' ? 'El tema volvió a estar visible.' : 'El comentario volvió a estar visible.');
  }

  /**
   * Texto corto del contenido para las listas. Si ya no está en la caché: con retirado=true se sabe que
   * lo baneó un moderador (ms-foro no se lo devuelve a quien no modera); si no, se da por eliminado.
   */
  describirContenido(tipo: TipoContenido, id: number, retirado = false): { extracto: string; temaId: number | null } {
    const faltante = (nombre: string, cargado: boolean) => ({
      extracto: cargado ? `${nombre} ${retirado ? 'retirado por moderación' : 'eliminado'}` : `${nombre} #${id}`,
      temaId: null,
    });
    if (tipo === 'TEMA') {
      const tema = this.temasRepo.buscarPorId(id);
      if (!tema) {
        return faltante('Tema', this.temasRepo.cargado());
      }
      return { extracto: tema.titulo, temaId: tema.id };
    }
    const comentario = this.comentariosRepo.buscarPorId(id);
    if (!comentario) {
      return faltante('Comentario', this.comentariosRepo.cargado());
    }
    const texto = comentario.contenido;
    return {
      extracto: texto.length > 90 ? `${texto.slice(0, 90)}...` : texto,
      temaId: comentario.temaId,
    };
  }

  /** Revisa en la caché que el contenido exista y esté en el estado esperado antes de llamar al backend. */
  private validarEstado(tipo: TipoContenido, contenidoId: number, banear: boolean): string | null {
    if (tipo === 'TEMA') {
      const tema = this.temasRepo.buscarPorId(contenidoId);
      if (!tema) {
        return 'El tema no existe.';
      }
      if (banear && tema.estado === 'BANEADO') {
        return 'El tema ya está baneado.';
      }
      if (!banear && tema.estado !== 'BANEADO') {
        return 'El tema no está baneado.';
      }
      return null;
    }
    const comentario = this.comentariosRepo.buscarPorId(contenidoId);
    if (!comentario) {
      return 'El comentario no existe.';
    }
    if (banear && comentario.baneado) {
      return 'El comentario ya está baneado.';
    }
    if (!banear && !comentario.baneado) {
      return 'El comentario no está baneado.';
    }
    return null;
  }

  private reflejarBaneo(tipo: TipoContenido, contenidoId: number, baneado: boolean): void {
    if (tipo === 'TEMA') {
      this.temasRepo.marcarEstado(contenidoId, baneado ? 'BANEADO' : 'ABIERTO');
    } else {
      this.comentariosRepo.marcarBaneo(contenidoId, baneado);
    }
  }

  /** ms-moderacion cerró los reportes pendientes del contenido baneado: se piden de nuevo. */
  private async recargarReportes(): Promise<void> {
    try {
      await this.reportesRepo.cargar(true);
    } catch {
      // La lista se corrige en la próxima recarga; el baneo ya quedó registrado.
    }
  }

  private detallar(reporte: Reporte): ReporteDetallado {
    const tema = reporte.tipoContenido === 'TEMA' ? this.temasRepo.buscarPorId(reporte.contenidoId) : undefined;
    const comentario =
      reporte.tipoContenido === 'COMENTARIO' ? this.comentariosRepo.buscarPorId(reporte.contenidoId) : undefined;
    // ms-moderacion cierra con "Sanción <id>: BANEAR" los reportes del contenido que se baneó.
    const retirado = reporte.estado === 'RESUELTO' && (reporte.resolucion ?? '').startsWith('Sanción');
    const { extracto, temaId } = this.describirContenido(reporte.tipoContenido, reporte.contenidoId, retirado);
    return {
      reporte,
      norma: this.normasRepo.buscarPorId(reporte.normaId),
      tema,
      comentario,
      extracto,
      temaId,
    };
  }
}
