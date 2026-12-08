import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject } from '@angular/core';
import { mensajeDeError } from '../api/api';
import { Categoria } from '../models/foro.model';
import { Gravedad, Norma } from '../models/moderacion.model';
import { Resultado, exito, fallo } from '../models/resultado.model';
import { Rol, Usuario } from '../models/usuario.model';
import { CategoriaRepository, TemaRepository } from '../repositories/foro.repository';
import { NormaRepository, ReporteRepository, SancionRepository } from '../repositories/moderacion.repository';
import { UsuarioRepository } from '../repositories/usuario.repository';
import { AuthFacade } from './auth.facade';
import { plural } from '../utils/plural';

export { ICONO_POR_DEFECTO, iconoDeCategoria } from '../repositories/foro.repository';

export type UsuarioAdmin = Usuario & { temas: number };

export interface DatosCategoria {
  nombre: string;
  descripcion: string;
}

export interface DatosNorma {
  titulo: string;
  descripcion: string;
  gravedad: Gravedad;
}

/**
 * Patrón Facade: operaciones exclusivas del rol ADMIN (cuentas, categorías y
 * normas) repartidas entre ms-usuarios, ms-foro y ms-moderacion. Revisa los
 * permisos y las reglas antes de llamar al backend, por ejemplo que un
 * administrador no se bloquee a sí mismo o que no se borre una categoría con
 * temas, y muestra el mensaje del servidor si este rechaza la operación.
 *
 * Patrón Observer: la lista de usuarios es un computed sobre el repositorio,
 * así la tabla de administración refleja al tiro los cambios de rol, los
 * bloqueos y las cuentas eliminadas.
 */
@Injectable({ providedIn: 'root' })
export class AdminFacade {
  private readonly auth = inject(AuthFacade);
  private readonly usuariosRepo = inject(UsuarioRepository);
  private readonly categoriasRepo = inject(CategoriaRepository);
  private readonly temasRepo = inject(TemaRepository);
  private readonly normasRepo = inject(NormaRepository);
  private readonly reportesRepo = inject(ReporteRepository);
  private readonly sancionesRepo = inject(SancionRepository);

  readonly usuarios = computed<UsuarioAdmin[]>(() => {
    const temas = this.temasRepo.todos();
    return this.usuariosRepo.todos().map((u) => ({
      ...u,
      temas: temas.filter((t) => t.usuarioId === u.id).length,
    }));
  });

  readonly usuariosCargados = this.usuariosRepo.cargado;

  readonly resumen = computed(() => {
    const usuarios = this.usuariosRepo.todos();
    return {
      total: usuarios.length,
      activos: usuarios.filter((u) => u.activo).length,
      bloqueados: usuarios.filter((u) => !u.activo).length,
      moderadores: usuarios.filter((u) => u.rol !== 'USUARIO').length,
    };
  });

  esUsuarioActual(id: number): boolean {
    return this.auth.usuarioActual()?.id === id;
  }

  // ---- Usuarios ----

  async cargarUsuarios(): Promise<Resultado> {
    const permiso = this.validarAdmin();
    if (permiso) {
      return fallo(permiso);
    }
    try {
      await this.usuariosRepo.cargar();
      return exito('Cuentas actualizadas.');
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  async cambiarRol(id: number, rol: Rol): Promise<Resultado> {
    const control = this.validarSobreOtro(id);
    if (control) {
      return fallo(control);
    }
    let rolId: number;
    try {
      rolId = await this.usuariosRepo.idDeRol(rol);
    } catch (error) {
      // idDeRol lanza un Error común cuando /api/roles no trae ese rol.
      return fallo(
        error instanceof HttpErrorResponse ? mensajeDeError(error) : `El rol ${rol} no existe en el servidor.`,
      );
    }
    try {
      const usuario = await this.usuariosRepo.actualizar(id, { rolId });
      return exito(`${usuario.nombreUsuario} ahora tiene el rol ${rol}.`);
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  async alternarBloqueo(id: number): Promise<Resultado> {
    const control = this.validarSobreOtro(id);
    if (control) {
      return fallo(control);
    }
    const usuario = this.usuariosRepo.buscarPorId(id)!;
    try {
      await this.usuariosRepo.actualizar(id, { activo: !usuario.activo });
      return exito(
        usuario.activo
          ? `La cuenta de ${usuario.nombreUsuario} quedó bloqueada.`
          : `La cuenta de ${usuario.nombreUsuario} volvió a estar activa.`,
      );
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  async eliminarUsuario(id: number): Promise<Resultado> {
    const control = this.validarSobreOtro(id);
    if (control) {
      return fallo(control);
    }
    const usuario = this.usuariosRepo.buscarPorId(id)!;
    try {
      await this.usuariosRepo.eliminar(id);
      return exito(`La cuenta de ${usuario.nombreUsuario} fue eliminada.`);
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  // ---- Categorías ----

  existeCategoria(nombre: string, excluirId: number | null = null): boolean {
    const encontrada = this.categoriasRepo.buscarPorNombre(nombre);
    return encontrada !== undefined && encontrada.id !== excluirId;
  }

  temasDeCategoria(id: number): number {
    return this.temasRepo.porCategoria(id).length;
  }

  async crearCategoria(datos: DatosCategoria): Promise<Resultado<Categoria>> {
    const permiso = this.validarAdmin();
    if (permiso) {
      return fallo(permiso);
    }
    if (this.existeCategoria(datos.nombre)) {
      return fallo('Ya existe una categoría con ese nombre.');
    }
    try {
      const categoria = await this.categoriasRepo.crear({
        nombre: datos.nombre.trim(),
        descripcion: datos.descripcion.trim(),
      });
      return exito(`La categoría "${categoria.nombre}" quedó creada.`, categoria);
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  async editarCategoria(id: number, datos: DatosCategoria): Promise<Resultado<Categoria>> {
    const permiso = this.validarAdmin();
    if (permiso) {
      return fallo(permiso);
    }
    if (!this.categoriasRepo.buscarPorId(id)) {
      return fallo('La categoría no existe.');
    }
    if (this.existeCategoria(datos.nombre, id)) {
      return fallo('Ya existe una categoría con ese nombre.');
    }
    try {
      const categoria = await this.categoriasRepo.actualizar(id, {
        nombre: datos.nombre.trim(),
        descripcion: datos.descripcion.trim(),
      });
      return exito('La categoría quedó actualizada.', categoria);
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  async eliminarCategoria(id: number): Promise<Resultado> {
    const permiso = this.validarAdmin();
    if (permiso) {
      return fallo(permiso);
    }
    const categoria = this.categoriasRepo.buscarPorId(id);
    if (!categoria) {
      return fallo('La categoría no existe.');
    }
    const temas = this.temasDeCategoria(id);
    if (temas > 0) {
      return fallo(
        `No se puede eliminar: la categoría tiene ${plural(temas, 'tema', 'temas')}. Muévelos o elimínalos primero.`,
      );
    }
    try {
      await this.categoriasRepo.eliminar(id);
      return exito(`La categoría "${categoria.nombre}" fue eliminada.`);
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  // ---- Normas ----

  existeNorma(titulo: string, excluirId: number | null = null): boolean {
    const encontrada = this.normasRepo.buscarPorTitulo(titulo);
    return encontrada !== undefined && encontrada.id !== excluirId;
  }

  usosDeNorma(id: number): number {
    return (
      this.reportesRepo.todos().filter((r) => r.normaId === id).length +
      this.sancionesRepo.todos().filter((s) => s.normaId === id).length
    );
  }

  async crearNorma(datos: DatosNorma): Promise<Resultado<Norma>> {
    const permiso = this.validarAdmin();
    if (permiso) {
      return fallo(permiso);
    }
    if (this.existeNorma(datos.titulo)) {
      return fallo('Ya existe una norma con ese título.');
    }
    try {
      const norma = await this.normasRepo.crear({
        codigo: this.siguienteCodigo(),
        titulo: datos.titulo.trim(),
        descripcion: datos.descripcion.trim(),
        gravedad: datos.gravedad,
        activa: true,
      });
      return exito(`La norma ${norma.codigo} quedó creada.`, norma);
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  async editarNorma(id: number, datos: DatosNorma): Promise<Resultado<Norma>> {
    const permiso = this.validarAdmin();
    if (permiso) {
      return fallo(permiso);
    }
    const actual = this.normasRepo.buscarPorId(id);
    if (!actual) {
      return fallo('La norma no existe.');
    }
    if (this.existeNorma(datos.titulo, id)) {
      return fallo('Ya existe una norma con ese título.');
    }
    try {
      const norma = await this.normasRepo.actualizar(id, {
        codigo: actual.codigo,
        titulo: datos.titulo.trim(),
        descripcion: datos.descripcion.trim(),
        gravedad: datos.gravedad,
        activa: actual.activa,
      });
      return exito(`La norma ${norma.codigo} quedó actualizada.`, norma);
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  /** Activa o desactiva una norma. Una norma desactivada no se puede citar en reportes ni baneos nuevos. */
  async alternarNorma(id: number): Promise<Resultado<Norma>> {
    const permiso = this.validarAdmin();
    if (permiso) {
      return fallo(permiso);
    }
    const actual = this.normasRepo.buscarPorId(id);
    if (!actual) {
      return fallo('La norma no existe.');
    }
    try {
      const norma = await this.normasRepo.actualizar(id, {
        codigo: actual.codigo,
        titulo: actual.titulo,
        descripcion: actual.descripcion,
        gravedad: actual.gravedad,
        activa: !actual.activa,
      });
      return exito(
        norma.activa
          ? `La norma ${norma.codigo} volvió a estar activa.`
          : `La norma ${norma.codigo} quedó desactivada.`,
        norma,
      );
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  async eliminarNorma(id: number): Promise<Resultado> {
    const permiso = this.validarAdmin();
    if (permiso) {
      return fallo(permiso);
    }
    const norma = this.normasRepo.buscarPorId(id);
    if (!norma) {
      return fallo('La norma no existe.');
    }
    const usos = this.usosDeNorma(id);
    if (usos > 0) {
      return fallo(
        `No se puede eliminar: la citan ${usos === 1 ? 'un reporte o sanción' : `${usos} reportes o sanciones`}. Desactívala en su lugar.`,
      );
    }
    try {
      await this.normasRepo.eliminar(id);
      return exito(`La norma ${norma.codigo} fue eliminada.`);
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  /** N + el número más alto en uso + 1 (ms-moderacion exige el formato N1 a N999). */
  private siguienteCodigo(): string {
    const maximo = this.normasRepo
      .todos()
      .map((n) => Number(n.codigo.replace(/^N/, '')))
      .filter((n) => Number.isInteger(n))
      .reduce((max, n) => Math.max(max, n), 0);
    return `N${maximo + 1}`;
  }

  /** Devuelve el mensaje de error, o null si la sesión es de un ADMIN. */
  private validarAdmin(): string | null {
    return this.auth.esAdmin() ? null : 'Solo un administrador puede hacer esto.';
  }

  /** Reglas comunes al actuar sobre la cuenta de otra persona. Devuelve el mensaje de error o null. */
  private validarSobreOtro(id: number): string | null {
    const permiso = this.validarAdmin();
    if (permiso) {
      return permiso;
    }
    if (!this.usuariosRepo.buscarPorId(id)) {
      return 'La cuenta no existe.';
    }
    if (this.esUsuarioActual(id)) {
      return 'No puedes cambiar tu propia cuenta desde la administración.';
    }
    return null;
  }
}
