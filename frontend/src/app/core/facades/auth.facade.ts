import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject } from '@angular/core';
import { conPunto, mensajeDeError } from '../api/api';
import { SesionStore } from '../api/sesion.store';
import { DatosPerfil, DatosRegistro, Rol, Usuario } from '../models/usuario.model';
import { Resultado, exito, fallo } from '../models/resultado.model';
import { AuthRepository } from '../repositories/auth.repository';
import { ComentarioRepository, TemaRepository } from '../repositories/foro.repository';
import { UsuarioRepository, aUsuario } from '../repositories/usuario.repository';
import { REGLAS_PASSWORD } from '../validators/agora.validators';

/** Datos que se muestran en el paso 2 de la recuperación de contraseña. */
export interface SolicitudRecuperacion {
  mensaje: string;
  /** El backend solo lo devuelve en modo demo (no hay servidor de correo). */
  codigo: string | null;
}

/**
 * Patrón Facade: punto único para todo lo que tiene que ver con la cuenta
 * (iniciar sesión, registrarse, recuperar la contraseña, modificar el perfil).
 * Los componentes no ven los repositorios ni el token: llaman a esta fachada
 * y observan sus signals (usuarioActual, rol, esModerador...).
 *
 * Patrón Observer: usuarioActual sale del SesionStore. Cuando la sesión se
 * abre, se cierra o vence (el interceptor la cierra ante un 401), la barra de
 * navegación, los guards y las fachadas que dependen del rol se actualizan solos.
 */
@Injectable({ providedIn: 'root' })
export class AuthFacade {
  private readonly sesion = inject(SesionStore);
  private readonly authApi = inject(AuthRepository);
  private readonly usuarios = inject(UsuarioRepository);
  private readonly temas = inject(TemaRepository);
  private readonly comentarios = inject(ComentarioRepository);

  /** Correo de la recuperación en curso (pasos 2 y 3). */
  private correoRecuperacion: string | null = null;
  private codigoVerificado: string | null = null;

  /** Usuario con sesión iniciada, o null. */
  readonly usuarioActual = computed<Usuario | null>(() => this.sesion.usuario());

  readonly estaAutenticado = computed(() => this.usuarioActual() !== null);
  readonly rol = computed<Rol | null>(() => this.usuarioActual()?.rol ?? null);
  readonly esAdmin = computed(() => this.rol() === 'ADMIN');
  /** MODERADOR y ADMIN pueden moderar. */
  readonly esModerador = computed(() => this.rol() === 'MODERADOR' || this.rol() === 'ADMIN');

  tieneRol(...roles: Rol[]): boolean {
    const rol = this.rol();
    return rol !== null && roles.includes(rol);
  }

  /** Cuenta conocida por nombre de usuario: la propia o una de la lista que carga un ADMIN o MODERADOR. */
  usuarioPorNombre(nombreUsuario: string): Usuario | undefined {
    const actual = this.usuarioActual();
    if (actual && actual.nombreUsuario === nombreUsuario) {
      return actual;
    }
    return this.usuarios.buscarPorNombreUsuario(nombreUsuario);
  }

  async iniciarSesion(identificador: string, password: string): Promise<Resultado<Usuario>> {
    try {
      const respuesta = await this.authApi.login(identificador.trim(), password);
      const usuario = aUsuario(respuesta.usuario);
      this.sesion.abrir({ token: respuesta.token, expiraEn: respuesta.expiraEn, usuario });
      return exito(`Hola de nuevo, ${usuario.nombreCompleto.split(' ')[0]}.`, usuario);
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  cerrarSesion(): void {
    this.sesion.cerrar();
    this.usuarios.vaciar();
  }

  /** Crea la cuenta (rol USUARIO) y deja la sesión iniciada. */
  async registrar(datos: DatosRegistro): Promise<Resultado<Usuario>> {
    const nombreUsuario = datos.nombreUsuario.trim().toLowerCase();
    const error = this.revisarPassword(datos.password, nombreUsuario);
    if (error) {
      return fallo(error);
    }
    try {
      await this.usuarios.registrar({
        nombreCompleto: datos.nombreCompleto.trim(),
        nombreUsuario,
        correo: datos.correo.trim().toLowerCase(),
        password: datos.password,
      });
    } catch (e) {
      return fallo(mensajeDeError(e));
    }
    const login = await this.iniciarSesion(nombreUsuario, datos.password);
    if (!login.ok) {
      // La cuenta ya existe: volver a registrarse daría "ya está registrado".
      return fallo(
        `Tu cuenta quedó creada, pero no pudimos iniciar sesión: ${login.mensaje} Inicia sesión con tus datos.`,
      );
    }
    return exito('Tu cuenta quedó creada. Ya puedes publicar y comentar.', login.dato);
  }

  /** Paso 1: pide un código para el correo. En modo demo el backend lo devuelve para mostrarlo en pantalla. */
  async solicitarRecuperacion(correo: string): Promise<Resultado<SolicitudRecuperacion>> {
    try {
      const respuesta = await this.authApi.solicitarRecuperacion(correo.trim().toLowerCase());
      this.correoRecuperacion = correo.trim().toLowerCase();
      this.codigoVerificado = null;
      const mensaje = conPunto(respuesta.mensaje);
      return exito(mensaje, { mensaje, codigo: respuesta.codigo ?? null });
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  /** Paso 2: revisa el código. Tras 3 intentos fallidos el backend lo anula y hay que pedir uno nuevo. */
  async verificarCodigo(codigo: string): Promise<Resultado> {
    if (!this.correoRecuperacion) {
      return fallo('Primero solicita un código.');
    }
    try {
      const respuesta = await this.authApi.verificarCodigo(this.correoRecuperacion, codigo.trim());
      this.codigoVerificado = codigo.trim();
      return exito(conPunto(respuesta.mensaje));
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  /** Paso 3: guarda la nueva contraseña. */
  async restablecerPassword(nueva: string): Promise<Resultado> {
    if (!this.correoRecuperacion || !this.codigoVerificado) {
      return fallo('Primero verifica el código que te enviamos.');
    }
    try {
      const respuesta = await this.authApi.restablecerPassword(this.correoRecuperacion, this.codigoVerificado, nueva);
      this.correoRecuperacion = null;
      this.codigoVerificado = null;
      return exito(conPunto(respuesta.mensaje));
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  async actualizarPerfil(datos: DatosPerfil): Promise<Resultado<Usuario>> {
    const actual = this.usuarioActual();
    if (!actual) {
      return fallo('Debes iniciar sesión.');
    }
    try {
      const actualizado = await this.usuarios.actualizar(actual.id, {
        nombreCompleto: datos.nombreCompleto.trim(),
        correo: datos.correo.trim().toLowerCase(),
      });
      this.sesion.actualizarUsuario(actualizado);
      return exito('Tus datos quedaron guardados.', actualizado);
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  async cambiarPassword(actualPassword: string, nueva: string): Promise<Resultado> {
    const actual = this.usuarioActual();
    if (!actual) {
      return fallo('Debes iniciar sesión.');
    }
    if (actualPassword === nueva) {
      return fallo('La nueva contraseña debe ser distinta de la actual.');
    }
    const error = this.revisarPassword(nueva, actual.nombreUsuario);
    if (error) {
      return fallo(error);
    }
    const rechazo = await this.confirmarPassword(actual, actualPassword, 'La contraseña actual no es correcta.');
    if (rechazo) {
      return fallo(rechazo);
    }
    try {
      await this.usuarios.actualizar(actual.id, { password: nueva });
      return exito('Tu contraseña cambió.');
    } catch (e) {
      return fallo(mensajeDeError(e));
    }
  }

  /** Elimina la cuenta propia. Los temas y comentarios quedan publicados con su autor. */
  async eliminarCuenta(password: string): Promise<Resultado> {
    const actual = this.usuarioActual();
    if (!actual) {
      return fallo('Debes iniciar sesión.');
    }
    if (actual.rol === 'ADMIN') {
      return fallo('Un administrador no puede eliminar su propia cuenta. Pide a otro administrador que lo haga.');
    }
    const rechazo = await this.confirmarPassword(actual, password, 'La contraseña no es correcta.');
    if (rechazo) {
      return fallo(rechazo);
    }
    try {
      await this.usuarios.eliminar(actual.id);
      this.cerrarSesion();
      return exito('Tu cuenta fue eliminada.');
    } catch (error) {
      return fallo(mensajeDeError(error));
    }
  }

  /** Cantidad de temas y comentarios de un usuario, para su perfil. */
  async actividadDe(usuarioId: number): Promise<{ temas: number; comentarios: number }> {
    const temas = this.temas.porUsuario(usuarioId).length;
    try {
      const comentarios = await this.comentarios.listar({ usuarioId });
      return { temas, comentarios: comentarios.length };
    } catch {
      return { temas, comentarios: 0 };
    }
  }

  /** ms-usuarios no pide la clave actual para cambiarla, así que se confirma con un login. */
  /**
   * Confirma la contraseña con un login. Devuelve null si es correcta o el mensaje para mostrar: solo un 401 significa
   * clave incorrecta; otro error (servidor caído, cuenta bloqueada) se muestra tal cual.
   */
  private async confirmarPassword(usuario: Usuario, password: string, siEsIncorrecta: string): Promise<string | null> {
    try {
      await this.authApi.login(usuario.nombreUsuario, password);
      return null;
    } catch (error) {
      return error instanceof HttpErrorResponse && error.status === 401 ? siEsIncorrecta : mensajeDeError(error);
    }
  }

  private revisarPassword(password: string, nombreUsuario: string): string | null {
    const incumplida = REGLAS_PASSWORD.find((r) => !r.cumple(password, nombreUsuario));
    return incumplida ? `La contraseña no cumple: ${incumplida.mensaje.toLowerCase()}.` : null;
  }
}
