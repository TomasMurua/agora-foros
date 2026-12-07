import { HttpErrorResponse } from '@angular/common/http';
import { InjectionToken } from '@angular/core';

/**
 * Prefijo de las llamadas a los microservicios. Vacío = mismo origen: en local
 * `ng serve` reenvía /api con proxy.conf.json, en Docker lo hace nginx y en la
 * nube Caddy, siempre según la ruta (/api/usuarios va a ms-usuarios, etc.).
 */
export const API_URL = new InjectionToken<string>('API_URL', { factory: () => '' });

/** Colección HAL de Spring HATEOAS: la lista viene en _embedded.<nombre>, que falta si está vacía. */
export interface ColeccionHal<T> {
  _embedded?: Record<string, T[]>;
}

export function listaHal<T>(respuesta: ColeccionHal<T> | null | undefined, clave: string): T[] {
  return respuesta?._embedded?.[clave] ?? [];
}

/** Cuerpo de error que devuelven los tres microservicios (GlobalExceptionHandler). */
interface ErrorApi {
  mensaje?: string;
  detalles?: Record<string, string>;
}

export const SIN_CONEXION = 'No hay conexión con el servidor. Revisa que los microservicios estén encendidos.';

/** Convierte cualquier error de una llamada HTTP en un mensaje para mostrar en pantalla. */
export function mensajeDeError(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) {
    return 'Ocurrió un error inesperado. Intenta de nuevo.';
  }
  if (error.status === 0) {
    return SIN_CONEXION;
  }
  const cuerpo = (typeof error.error === 'object' && error.error !== null ? error.error : {}) as ErrorApi;
  const detalle = cuerpo.detalles ? Object.values(cuerpo.detalles)[0] : undefined;
  const texto = detalle ?? cuerpo.mensaje;
  if (texto) {
    return conPunto(texto);
  }
  switch (error.status) {
    case 401:
      return 'Tu sesión venció. Vuelve a iniciar sesión.';
    case 403:
      return 'No tienes permiso para hacer esto.';
    case 404:
      return 'No encontramos lo que buscabas.';
    default:
      return 'El servidor no pudo completar la operación. Intenta de nuevo.';
  }
}

/** Los mensajes del backend no terminan en punto; los de la interfaz sí. */
export function conPunto(texto: string): string {
  const limpio = texto.trim();
  return /[.!?]$/.test(limpio) ? limpio : `${limpio}.`;
}
