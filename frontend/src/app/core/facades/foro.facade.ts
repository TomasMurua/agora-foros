import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { mensajeDeError } from '../api/api';
import {
  Categoria,
  Comentario,
  DatosTema,
  FiltrosTemas,
  ResumenTema,
  Tema,
} from '../models/foro.model';
import { Resultado, exito, fallo, noEncontrado } from '../models/resultado.model';
import { CategoriaRepository, ComentarioRepository, TemaRepository } from '../repositories/foro.repository';
import { normalizar } from '../utils/texto';
import { AuthFacade } from './auth.facade';

export { normalizar } from '../utils/texto';

/**
 * Patrón Facade: reúne categorías, temas y comentarios de ms-foro en una sola
 * API para los componentes. Aquí viven las reglas que la interfaz necesita
 * saber antes de llamar al backend (quién ve un tema baneado, quién puede
 * editar, cerrar o eliminar, que no se comente un tema cerrado); ms-foro las
 * vuelve a revisar y es quien tiene la última palabra.
 *
 * Patrón Observer: las listas que expone (categorias, temasVisibles,
 * temasPopulares, estadisticas) son computed que observan los repositorios y
 * la sesión. Cuando alguien publica, comenta o un moderador banea, cada
 * pantalla que las lee se actualiza sin pedir los datos de nuevo.
 */
@Injectable({ providedIn: 'root' })
export class ForoFacade {
  private readonly auth = inject(AuthFacade);
  private readonly categoriasRepo = inject(CategoriaRepository);
  private readonly temasRepo = inject(TemaRepository);
  private readonly comentariosRepo = inject(ComentarioRepository);

  private readonly _errorCarga = signal<string | null>(null);

  /** true cuando ya llegaron las categorías y los temas del backend. */
  readonly listo = computed(() => this.categoriasRepo.cargado() && this.temasRepo.cargado());

  /** Mensaje del último recargar() que falló; null si cargó bien o está cargando. */
  readonly errorCarga = this._errorCarga.asReadonly();

  readonly categorias = computed(() =>
    [...this.categoriasRepo.todos()].sort((a, b) => a.id - b.id),
  );

  /** Temas que el usuario actual puede ver: los baneados solo los ven MODERADOR y ADMIN. */
  readonly temasVisibles = computed(() => {
    const modera = this.auth.esModerador();
    return this.temasRepo.todos().filter((t) => modera || t.estado !== 'BANEADO');
  });

  readonly temasPopulares = computed(() =>
    this.resumir(
      this.temasVisibles()
        .filter((t) => t.estado !== 'BANEADO')
        .sort((a, b) => b.vistas - a.vistas)
        .slice(0, 4),
    ),
  );

  readonly temasRecientes = computed(() =>
    this.resumir(
      this.temasVisibles()
        .filter((t) => t.estado !== 'BANEADO')
        .sort((a, b) => b.fechaCreacion.localeCompare(a.fechaCreacion))
        .slice(0, 5),
    ),
  );

  readonly estadisticas = computed(() => {
    const publicados = this.temasRepo.todos().filter((t) => t.estado !== 'BANEADO');
    return {
      temas: publicados.length,
      comentarios: publicados.reduce((suma, t) => suma + t.cantidadComentarios, 0),
      categorias: this.categoriasRepo.todos().length,
    };
  });

  /** Autores con temas visibles, para el filtro de la búsqueda. */
  readonly autores = computed(() =>
    [...new Set(this.temasVisibles().map((t) => t.autor))].sort((a, b) => a.localeCompare(b)),
  );

  readonly misTemas = computed(() => {
    const usuario = this.auth.usuarioActual();
    if (!usuario) {
      return [];
    }
    return this.resumir(
      this.temasRepo
        .porUsuario(usuario.id)
        .sort((a, b) => b.fechaCreacion.localeCompare(a.fechaCreacion)),
    );
  });

  /**
   * Pide de nuevo categorías y temas. Se llama al abrir la aplicación y cada
   * vez que cambia la sesión, porque ms-foro responde distinto según quién
   * consulta (los temas baneados solo llegan a MODERADOR y ADMIN). Con
   * vaciarComentarios=false (botón Reintentar) conserva los comentarios ya cargados.
   */
  async recargar(vaciarComentarios = true): Promise<Resultado> {
    if (vaciarComentarios) {
      this.comentariosRepo.vaciar();
    }
    this._errorCarga.set(null);
    try {
      await Promise.all([this.categoriasRepo.cargar(), this.temasRepo.cargar()]);
      return exito('Datos del foro actualizados.');
    } catch (error) {
      const mensaje = mensajeDeError(error);
      this._errorCarga.set(mensaje);
      return fallo(mensaje);
    }
  }

  categoriaPorId(id: number): Categoria | undefined {
    return this.categoriasRepo.buscarPorId(id);
  }

  /** Cantidad de temas visibles por categoría. */
  temasEnCategoria(categoriaId: number): number {
    return this.temasVisibles().filter((t) => t.categoriaId === categoriaId && t.estado !== 'BANEADO')
      .length;
  }

  /** Devuelve el tema aunque esté baneado; la pantalla decide qué mostrar con puedeVerTema(). */
  temaPorId(id: number): Tema | undefined {
    return this.temasRepo.buscarPorId(id);
  }

  /**
   * Abre un tema: lo pide a ms-foro (que suma la visita) junto con sus
   * comentarios. Si ya no existe o no se puede ver, lo saca de la caché.
   */
  async abrirTema(id: number): Promise<Resultado<Tema>> {
    try {
      const tema = await this.temasRepo.obtener(id, true);
      await this.comentariosRepo.cargarDeTema(id);
      return exito('', tema);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) {
        this.temasRepo.olvidar(id);
        this.comentariosRepo.quitarDeTema(id);
        return noEncontrado('El tema no existe.');
      }
      return fallo(mensajeDeError(error));
    }
  }

  puedeVerTema(tema: Tema): boolean {
    return tema.estado !== 'BANEADO' || this.auth.esModerador();
  }

  resumenDe(tema: Tema): ResumenTema {
    return {
      tema,
      categoria: this.categoriasRepo.buscarPorId(tema.categoriaId),
      comentarios: tema.cantidadComentarios,
    };
  }

  buscarTemas(filtros: FiltrosTemas): ResumenTema[] {
    const texto = normalizar(filtros.texto ?? '');
    const autor = normalizar(filtros.autor ?? '');
    const lista = this.temasVisibles().filter((t) => {
      if (filtros.categoriaId && t.categoriaId !== Number(filtros.categoriaId)) {
        return false;
      }
      if (filtros.estado && t.estado !== filtros.estado) {
        return false;
      }
      if (autor && !normalizar(t.autor).includes(autor)) {
        return false;
      }
      if (texto) {
        return normalizar(`${t.titulo} ${t.contenido}`).includes(texto);
      }
      return true;
    });
    const resumenes = this.resumir(lista);
    switch (filtros.orden) {
      case 'populares':
        return resumenes.sort((a, b) => b.tema.vistas - a.tema.vistas);
      case 'comentados':
        return resumenes.sort((a, b) => b.comentarios - a.comentarios);
      default:
        return resumenes.sort((a, b) => b.tema.fechaCreacion.localeCompare(a.tema.fechaCreacion));
    }
  }

  temasDeCategoria(categoriaId: number): ResumenTema[] {
    return this.resumir(
      this.temasVisibles()
        .filter((t) => t.categoriaId === categoriaId)
        .sort((a, b) => b.fechaCreacion.localeCompare(a.fechaCreacion)),
    );
  }

  /** Comentarios en orden de publicación. Los baneados se incluyen; la vista muestra un aviso en su lugar. */
  comentariosDeTema(temaId: number): Comentario[] {
    return this.comentariosRepo
      .porTema(temaId)
      .sort((a, b) => a.fechaCreacion.localeCompare(b.fechaCreacion));
  }

  // ---- Permisos ----

  esAutor(tema: { usuarioId: number }): boolean {
    return this.auth.usuarioActual()?.id === tema.usuarioId;
  }

  puedeEditarTema(tema: Tema): boolean {
    return this.esAutor(tema) && tema.estado !== 'BANEADO';
  }

  puedeCambiarEstado(tema: Tema): boolean {
    return tema.estado !== 'BANEADO' && (this.esAutor(tema) || this.auth.esModerador());
  }

  puedeEliminarTema(tema: Tema): boolean {
    return this.esAutor(tema) || this.auth.esModerador();
  }

  puedeComentar(tema: Tema): boolean {
    return this.auth.estaAutenticado() && tema.estado === 'ABIERTO';
  }

  puedeEditarComentario(comentario: Comentario): boolean {
    return this.esAutor(comentario) && !comentario.baneado;
  }

  puedeEliminarComentario(comentario: Comentario): boolean {
    return this.esAutor(comentario) || this.auth.esModerador();
  }

  // ---- Operaciones ----

  async publicarTema(datos: DatosTema): Promise<Resultado<Tema>> {
    if (!this.auth.usuarioActual()) {
      return fallo('Debes iniciar sesión para publicar.');
    }
    if (!this.categoriasRepo.buscarPorId(Number(datos.categoriaId))) {
      return fallo('La categoría elegida no existe.');
    }
    try {
      const tema = await this.temasRepo.crear({
        categoriaId: Number(datos.categoriaId),
        titulo: datos.titulo.trim(),
        contenido: datos.contenido.trim(),
      });
      return exito('Tu tema quedó publicado.', tema);
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  async editarTema(id: number, datos: DatosTema): Promise<Resultado<Tema>> {
    const tema = this.temasRepo.buscarPorId(id);
    if (!tema) {
      return fallo('El tema no existe.');
    }
    if (!this.puedeEditarTema(tema)) {
      return fallo('Solo el autor puede editar este tema.');
    }
    if (!this.categoriasRepo.buscarPorId(Number(datos.categoriaId))) {
      return fallo('La categoría elegida no existe.');
    }
    try {
      const actualizado = await this.temasRepo.actualizar(id, {
        titulo: datos.titulo.trim(),
        categoriaId: Number(datos.categoriaId),
        contenido: datos.contenido.trim(),
      });
      return exito('Los cambios del tema quedaron guardados.', actualizado);
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  /** Cierra un tema abierto o reabre uno cerrado. */
  async alternarEstadoTema(id: number): Promise<Resultado<Tema>> {
    const tema = this.temasRepo.buscarPorId(id);
    if (!tema) {
      return fallo('El tema no existe.');
    }
    if (!this.puedeCambiarEstado(tema)) {
      return fallo('No tienes permiso para cambiar el estado de este tema.');
    }
    const estado = tema.estado === 'ABIERTO' ? 'CERRADO' : 'ABIERTO';
    try {
      const actualizado = await this.temasRepo.actualizar(id, { estado });
      return exito(
        estado === 'CERRADO' ? 'El tema quedó cerrado. Ya no recibe comentarios.' : 'El tema volvió a abrirse.',
        actualizado,
      );
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  async eliminarTema(id: number): Promise<Resultado> {
    const tema = this.temasRepo.buscarPorId(id);
    if (!tema) {
      return fallo('El tema no existe.');
    }
    if (!this.puedeEliminarTema(tema)) {
      return fallo('No tienes permiso para eliminar este tema.');
    }
    try {
      await this.temasRepo.eliminar(id);
      this.comentariosRepo.quitarDeTema(id);
      return exito('El tema y sus comentarios fueron eliminados.');
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  async comentar(temaId: number, contenido: string): Promise<Resultado<Comentario>> {
    const tema = this.temasRepo.buscarPorId(temaId);
    if (!this.auth.usuarioActual()) {
      return fallo('Debes iniciar sesión para comentar.');
    }
    if (!tema || !this.puedeVerTema(tema)) {
      return fallo('El tema no existe.');
    }
    if (tema.estado !== 'ABIERTO') {
      return fallo(`El tema está ${tema.estado === 'BANEADO' ? 'baneado' : 'cerrado'} y no recibe comentarios.`);
    }
    try {
      const comentario = await this.comentariosRepo.crear(temaId, contenido.trim());
      await this.refrescarContador(temaId);
      return exito('Tu comentario quedó publicado.', comentario);
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  async editarComentario(id: number, contenido: string): Promise<Resultado<Comentario>> {
    const comentario = this.comentariosRepo.buscarPorId(id);
    if (!comentario) {
      return fallo('El comentario no existe.');
    }
    if (!this.puedeEditarComentario(comentario)) {
      return fallo('Solo el autor puede editar este comentario.');
    }
    try {
      const actualizado = await this.comentariosRepo.actualizar(id, contenido.trim());
      return exito('El comentario quedó actualizado.', actualizado);
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  async eliminarComentario(id: number): Promise<Resultado> {
    const comentario = this.comentariosRepo.buscarPorId(id);
    if (!comentario) {
      return fallo('El comentario no existe.');
    }
    if (!this.puedeEliminarComentario(comentario)) {
      return fallo('No tienes permiso para eliminar este comentario.');
    }
    try {
      await this.comentariosRepo.eliminar(id);
      await this.refrescarContador(comentario.temaId);
      return exito('El comentario fue eliminado.');
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  /** Vuelve a pedir el tema (sin sumar visita) para tener el contador de comentarios al día. */
  private async refrescarContador(temaId: number): Promise<void> {
    try {
      await this.temasRepo.obtener(temaId, false);
    } catch {
      // El contador se corrige en la próxima recarga; el comentario ya quedó guardado.
    }
  }

  private resumir(temas: Tema[]): ResumenTema[] {
    return temas.map((t) => this.resumenDe(t));
  }
}
