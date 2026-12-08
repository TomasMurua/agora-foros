import { Injectable, computed, signal } from '@angular/core';
import { Usuario } from '../models/usuario.model';

const CLAVE_SESION = 'agora.sesion';

/** Lo que devuelve ms-usuarios al iniciar sesión, ya convertido al modelo del frontend. */
export interface Sesion {
  token: string;
  expiraEn: string;
  usuario: Usuario;
}

/**
 * Guarda el token JWT y la cuenta con sesión iniciada. Es un servicio aparte
 * (y no parte de AuthFacade) para que el interceptor HTTP pueda leer el token
 * sin depender de las fachadas. Se guarda en sessionStorage para que un
 * refresco de la página no cierre la sesión; al cerrar la pestaña se pierde.
 */
@Injectable({ providedIn: 'root' })
export class SesionStore {
  private readonly estado = signal<Sesion | null>(this.leerGuardada());

  readonly sesion = this.estado.asReadonly();
  readonly usuario = computed(() => this.estado()?.usuario ?? null);
  readonly token = computed(() => this.estado()?.token ?? null);

  abrir(sesion: Sesion): void {
    this.estado.set(sesion);
    this.guardar(sesion);
  }

  /** Reemplaza los datos de la cuenta (por ejemplo, después de editar el perfil) sin tocar el token. */
  actualizarUsuario(usuario: Usuario): void {
    const actual = this.estado();
    if (actual) {
      this.abrir({ ...actual, usuario });
    }
  }

  cerrar(): void {
    this.estado.set(null);
    this.guardar(null);
  }

  private guardar(sesion: Sesion | null): void {
    try {
      if (sesion) {
        sessionStorage.setItem(CLAVE_SESION, JSON.stringify(sesion));
      } else {
        sessionStorage.removeItem(CLAVE_SESION);
      }
    } catch {
      // Sin sessionStorage la sesión dura hasta el próximo refresco.
    }
  }

  private leerGuardada(): Sesion | null {
    try {
      const texto = sessionStorage.getItem(CLAVE_SESION);
      const sesion = texto ? (JSON.parse(texto) as Sesion) : null;
      // Una fecha inválida da NaN y la comparación es falsa: también cuenta como vencida.
      const vigente = Date.parse(sesion?.expiraEn ?? '') > Date.now();
      if (!sesion?.token || !sesion.usuario || !vigente) {
        sessionStorage.removeItem(CLAVE_SESION);
        return null;
      }
      return sesion;
    } catch {
      this.borrarGuardada();
      return null;
    }
  }

  private borrarGuardada(): void {
    try {
      sessionStorage.removeItem(CLAVE_SESION);
    } catch {
      // sessionStorage bloqueado: no hay nada que limpiar.
    }
  }
}
