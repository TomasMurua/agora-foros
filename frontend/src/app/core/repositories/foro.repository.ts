import { Injectable } from '@angular/core';
import { ColeccionHal, listaHal } from '../api/api';
import { Categoria, Comentario, EstadoTema, Tema } from '../models/foro.model';
import { normalizar } from '../utils/texto';
import { RepositorioHttp } from './repositorio-http';

/** Categoría como la devuelve ms-foro (sin ícono: el ícono es solo de la interfaz). */
interface CategoriaDto {
  id: number;
  nombre: string;
  descripcion: string | null;
  cantidadTemas: number;
  fechaCreacion: string;
}

type TemaDto = Tema;
type ComentarioDto = Comentario;

export interface DatosCategoriaApi {
  nombre: string;
  descripcion: string;
}

export interface CambiosTema {
  categoriaId?: number;
  titulo?: string;
  contenido?: string;
  estado?: EstadoTema;
}

/** Ícono de Bootstrap Icons según palabras del nombre de la categoría. */
const ICONOS_POR_PALABRA: readonly [string, string][] = [
  ['tecnolog', 'cpu'],
  ['program', 'cpu'],
  ['videojuego', 'controller'],
  ['juego', 'controller'],
  ['cine', 'film'],
  ['serie', 'film'],
  ['deporte', 'trophy'],
  ['musica', 'music-note-beamed'],
  ['libro', 'book'],
  ['lectura', 'book'],
  ['foto', 'camera'],
  ['cocina', 'cup-hot'],
  ['viaje', 'globe-americas'],
];

export const ICONO_POR_DEFECTO = 'chat-square-text';

export function iconoDeCategoria(nombre: string): string {
  const texto = normalizar(nombre);
  return ICONOS_POR_PALABRA.find(([palabra]) => texto.includes(palabra))?.[1] ?? ICONO_POR_DEFECTO;
}

function aCategoria(dto: CategoriaDto): Categoria {
  return { ...dto, descripcion: dto.descripcion ?? '', icono: iconoDeCategoria(dto.nombre) };
}

/** Patrón Repository: categorías de ms-foro (/api/categorias). */
@Injectable({ providedIn: 'root' })
export class CategoriaRepository extends RepositorioHttp<Categoria> {
  async cargar(): Promise<Categoria[]> {
    const respuesta = await this.get<ColeccionHal<CategoriaDto>>('/api/categorias');
    return this.reemplazarTodos(listaHal(respuesta, 'categorias').map(aCategoria));
  }

  buscarPorNombre(nombre: string): Categoria | undefined {
    const buscado = nombre.trim().toLowerCase();
    return this.todos().find((c) => c.nombre.toLowerCase() === buscado);
  }

  async crear(datos: DatosCategoriaApi): Promise<Categoria> {
    return this.guardarEnCache(aCategoria(await this.post<CategoriaDto>('/api/categorias', datos)));
  }

  async actualizar(id: number, datos: DatosCategoriaApi): Promise<Categoria> {
    return this.guardarEnCache(aCategoria(await this.put<CategoriaDto>(`/api/categorias/${id}`, datos)));
  }

  async eliminar(id: number): Promise<void> {
    await this.delete(`/api/categorias/${id}`);
    this.quitarDeCache(id);
  }
}

/**
 * Patrón Repository: temas de ms-foro (/api/temas). ms-foro ya decide qué
 * temas ve cada rol: los baneados solo llegan si el token es de MODERADOR o ADMIN.
 */
@Injectable({ providedIn: 'root' })
export class TemaRepository extends RepositorioHttp<Tema> {
  async cargar(): Promise<Tema[]> {
    const respuesta = await this.get<ColeccionHal<TemaDto>>('/api/temas');
    return this.reemplazarTodos(listaHal(respuesta, 'temas'));
  }

  /** Detalle de un tema. Con sumarVisita=true ms-foro cuenta la visita. */
  async obtener(id: number, sumarVisita: boolean): Promise<Tema> {
    return this.guardarEnCache(await this.get<TemaDto>(`/api/temas/${id}`, { sumarVisita }));
  }

  porCategoria(categoriaId: number): Tema[] {
    return this.todos().filter((t) => t.categoriaId === categoriaId);
  }

  porUsuario(usuarioId: number): Tema[] {
    return this.todos().filter((t) => t.usuarioId === usuarioId);
  }

  async crear(datos: { categoriaId: number; titulo: string; contenido: string }): Promise<Tema> {
    return this.guardarEnCache(await this.post<TemaDto>('/api/temas', datos));
  }

  async actualizar(id: number, cambios: CambiosTema): Promise<Tema> {
    return this.guardarEnCache(await this.put<TemaDto>(`/api/temas/${id}`, cambios));
  }

  async eliminar(id: number): Promise<void> {
    await this.delete(`/api/temas/${id}`);
    this.quitarDeCache(id);
  }

  /** Saca de la caché un tema que ms-foro ya no devuelve (otra persona lo borró). */
  olvidar(id: number): void {
    this.quitarDeCache(id);
  }

  /** Pone el estado que dejó ms-moderacion después de banear o restaurar, sin volver a pedir la lista. */
  marcarEstado(id: number, estado: EstadoTema): void {
    const tema = this.buscarPorId(id);
    if (tema) {
      this.guardarEnCache({ ...tema, estado });
    }
  }
}

/**
 * Patrón Repository: comentarios de ms-foro. La caché junta lo que se va
 * pidiendo: los comentarios de cada tema que se abre, o la lista general que
 * usa el panel de moderación.
 */
@Injectable({ providedIn: 'root' })
export class ComentarioRepository extends RepositorioHttp<Comentario> {
  /** Lista general (GET /api/comentarios), por ejemplo para el panel de moderación. */
  async cargar(): Promise<Comentario[]> {
    return this.reemplazarTodos(await this.listar());
  }

  /** Consulta sin tocar la caché. */
  async listar(filtros: { usuarioId?: number; baneado?: boolean } = {}): Promise<Comentario[]> {
    const respuesta = await this.get<ColeccionHal<ComentarioDto>>('/api/comentarios', filtros);
    return listaHal(respuesta, 'comentarios');
  }

  /** Trae los comentarios de un tema y reemplaza los que había de ese tema en la caché. */
  async cargarDeTema(temaId: number): Promise<Comentario[]> {
    const respuesta = await this.get<ColeccionHal<ComentarioDto>>(`/api/temas/${temaId}/comentarios`);
    const comentarios = listaHal(respuesta, 'comentarios');
    this.quitarDeCacheDonde((c) => c.temaId === temaId);
    comentarios.forEach((c) => this.guardarEnCache(c));
    return comentarios;
  }

  porTema(temaId: number): Comentario[] {
    return this.todos().filter((c) => c.temaId === temaId);
  }

  async crear(temaId: number, contenido: string): Promise<Comentario> {
    return this.guardarEnCache(await this.post<ComentarioDto>(`/api/temas/${temaId}/comentarios`, { contenido }));
  }

  async actualizar(id: number, contenido: string): Promise<Comentario> {
    return this.guardarEnCache(await this.put<ComentarioDto>(`/api/comentarios/${id}`, { contenido }));
  }

  async eliminar(id: number): Promise<void> {
    await this.delete(`/api/comentarios/${id}`);
    this.quitarDeCache(id);
  }

  quitarDeTema(temaId: number): void {
    this.quitarDeCacheDonde((c) => c.temaId === temaId);
  }

  marcarBaneo(id: number, baneado: boolean): void {
    const comentario = this.buscarPorId(id);
    if (comentario) {
      this.guardarEnCache({ ...comentario, baneado });
    }
  }
}
