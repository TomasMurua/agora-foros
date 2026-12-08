import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { API_URL } from '../api/api';
import { SesionStore } from '../api/sesion.store';

/**
 * Agrega "Authorization: Bearer <token>" a las llamadas a /api cuando hay
 * sesión (patrón Chain of Responsibility de los interceptores de Angular). Solo
 * a las rutas que empiezan con API_URL, para que el token no salga hacia otro
 * dominio. Si el backend responde 401 a una llamada que llevaba token, el token
 * venció o dejó de ser válido: se cierra la sesión para que la interfaz no
 * siga mostrando opciones que el servidor ya no acepta.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const sesion = inject(SesionStore);
  const token = sesion.token();
  if (!token || !esLlamadaApi(req.url, inject(API_URL))) {
    return next(req);
  }
  const conToken = req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
  return next(conToken).pipe(
    catchError((error: unknown) => {
      // Solo si la sesión sigue siendo la del token rechazado: un 401 que llega tarde no cierra un login nuevo.
      if (error instanceof HttpErrorResponse && error.status === 401 && sesion.token() === token) {
        sesion.cerrar();
      }
      return throwError(() => error);
    }),
  );
};

/**
 * /api/auth (login y recuperación) no lleva token: así un 401 por contraseña
 * incorrecta, por ejemplo al confirmar la clave actual, no cierra la sesión.
 */
function esLlamadaApi(url: string, base: string): boolean {
  return url.startsWith(`${base}/api/`) && !url.startsWith(`${base}/api/auth/`);
}
