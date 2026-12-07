import { Injectable } from '@angular/core';
import { ColeccionHal, listaHal } from '../api/api';
import {
  AccionSancion,
  EstadoReporte,
  Gravedad,
  Norma,
  Reporte,
  Sancion,
  TipoContenido,
} from '../models/moderacion.model';
import { RepositorioHttp } from './repositorio-http';

/** Reporte como lo devuelve ms-moderacion. */
interface ReporteDto {
  id: number;
  tipoContenido: TipoContenido;
  contenidoId: number;
  normaId: number;
  norma: string;
  motivo: string;
  usuarioId: number;
  reportadoPor: string;
  estado: EstadoReporte;
  resueltoPor: string | null;
  observacion: string | null;
  fechaCreacion: string;
  fechaResolucion: string | null;
}

type SancionDto = Sancion;

export interface DatosNormaApi {
  codigo: string;
  titulo: string;
  descripcion: string;
  gravedad: Gravedad;
  activa: boolean;
}

export interface DatosSancionApi {
  tipoContenido: TipoContenido;
  contenidoId: number;
  accion: AccionSancion;
  normaId: number | null;
  motivo: string;
  reporteId?: number | null;
}

function aReporte(dto: ReporteDto): Reporte {
  return {
    id: dto.id,
    tipoContenido: dto.tipoContenido,
    contenidoId: dto.contenidoId,
    normaId: dto.normaId,
    norma: dto.norma,
    motivo: dto.motivo,
    reportanteId: dto.usuarioId,
    reportante: dto.reportadoPor,
    estado: dto.estado,
    fechaCreacion: dto.fechaCreacion,
    fechaResolucion: dto.fechaResolucion,
    resueltoPor: dto.resueltoPor,
    resolucion: dto.observacion,
  };
}

/** Patrón Repository: normas del foro de ms-moderacion (/api/normas). */
@Injectable({ providedIn: 'root' })
export class NormaRepository extends RepositorioHttp<Norma> {
  async cargar(): Promise<Norma[]> {
    const respuesta = await this.get<ColeccionHal<Norma>>('/api/normas');
    return this.reemplazarTodos(listaHal(respuesta, 'normas'));
  }

  buscarPorTitulo(titulo: string): Norma | undefined {
    const buscado = titulo.trim().toLowerCase();
    return this.todos().find((n) => n.titulo.toLowerCase() === buscado);
  }

  async crear(datos: DatosNormaApi): Promise<Norma> {
    return this.guardarEnCache(await this.post<Norma>('/api/normas', datos));
  }

  async actualizar(id: number, datos: DatosNormaApi): Promise<Norma> {
    return this.guardarEnCache(await this.put<Norma>(`/api/normas/${id}`, datos));
  }

  async eliminar(id: number): Promise<void> {
    await this.delete(`/api/normas/${id}`);
    this.quitarDeCache(id);
  }
}

/**
 * Patrón Repository: reportes de ms-moderacion (/api/reportes). MODERADOR y
 * ADMIN cargan todos; el resto, solo los propios (/api/reportes/mios).
 */
@Injectable({ providedIn: 'root' })
export class ReporteRepository extends RepositorioHttp<Reporte> {
  async cargar(todos: boolean): Promise<Reporte[]> {
    const respuesta = await this.get<ColeccionHal<ReporteDto>>(todos ? '/api/reportes' : '/api/reportes/mios');
    return this.reemplazarTodos(listaHal(respuesta, 'reportes').map(aReporte));
  }

  deContenido(tipo: TipoContenido, contenidoId: number): Reporte[] {
    return this.todos().filter((r) => r.tipoContenido === tipo && r.contenidoId === contenidoId);
  }

  async crear(datos: { tipoContenido: TipoContenido; contenidoId: number; normaId: number; motivo: string }): Promise<Reporte> {
    return this.guardarEnCache(aReporte(await this.post<ReporteDto>('/api/reportes', datos)));
  }

  /** Cierra un reporte como RESUELTO o DESCARTADO. */
  async resolver(id: number, estado: Exclude<EstadoReporte, 'PENDIENTE'>, observacion: string): Promise<Reporte> {
    return this.guardarEnCache(aReporte(await this.put<ReporteDto>(`/api/reportes/${id}`, { estado, observacion })));
  }

  async eliminar(id: number): Promise<void> {
    await this.delete(`/api/reportes/${id}`);
    this.quitarDeCache(id);
  }
}

/**
 * Patrón Repository: historial de sanciones de ms-moderacion (/api/sanciones).
 * Registrar una sanción es lo que banea o restaura: ms-moderacion llama a
 * ms-foro y cierra los reportes pendientes del contenido.
 */
@Injectable({ providedIn: 'root' })
export class SancionRepository extends RepositorioHttp<Sancion> {
  async cargar(): Promise<Sancion[]> {
    const respuesta = await this.get<ColeccionHal<SancionDto>>('/api/sanciones');
    return this.reemplazarTodos(listaHal(respuesta, 'sanciones'));
  }

  async registrar(datos: DatosSancionApi): Promise<Sancion> {
    return this.guardarEnCache(await this.post<SancionDto>('/api/sanciones', datos));
  }

  async actualizar(id: number, motivo: string, normaId: number | null): Promise<Sancion> {
    return this.guardarEnCache(await this.put<SancionDto>(`/api/sanciones/${id}`, { motivo, normaId }));
  }

  async eliminar(id: number): Promise<void> {
    await this.delete(`/api/sanciones/${id}`);
    this.quitarDeCache(id);
  }
}
