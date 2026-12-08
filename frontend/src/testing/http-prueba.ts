import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SesionStore } from '../app/core/api/sesion.store';
import { aUsuario } from '../app/core/repositories/usuario.repository';
import { Rol } from '../app/core/models/usuario.model';
import { USUARIOS_DTO } from './datos-prueba';

/** Arma una colección HAL como las de Spring HATEOAS: { _embedded: { <clave>: [...] } }. */
export function hal<T>(clave: string, lista: T[]): { _embedded?: Record<string, T[]> } {
  return lista.length ? { _embedded: { [clave]: lista } } : {};
}

/** Cuerpo de error de los microservicios (GlobalExceptionHandler). */
export function errorApi(status: number, mensaje: string, detalles?: Record<string, string>) {
  return {
    body: { status, error: 'Error', mensaje, ...(detalles ? { detalles } : {}) },
    opts: { status, statusText: 'Error' },
  };
}

/** Responde con error a una petición pendiente. */
export function fallar(req: TestRequest, status: number, mensaje: string): void {
  const e = errorApi(status, mensaje);
  req.flush(e.body, e.opts);
}

/** Deja que corran las promesas encadenadas (await) después de responder una petición. */
export async function esperar(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
  }
  await new Promise((r) => setTimeout(r));
}

/**
 * Espera a que la promesa haga su petición, la responde y devuelve el resultado.
 * Sirve para operaciones que hacen una sola llamada HTTP.
 */
export async function responder<T>(
  promesa: Promise<T>,
  metodo: string,
  url: string,
  cuerpo: unknown,
  opciones?: { status?: number; statusText?: string },
): Promise<T> {
  await esperar();
  const http = TestBed.inject(HttpTestingController);
  http.expectOne((r) => r.method === metodo && r.urlWithParams === url).flush(cuerpo as never, opciones);
  return promesa;
}

/** Abre una sesión de prueba con una de las cuentas de USUARIOS_DTO, sin pasar por HTTP. */
export function iniciarSesionComo(rol: Rol | 'camila' | 'matias'): void {
  const nombres: Record<string, string> = {
    ADMIN: 'admin',
    MODERADOR: 'moderador',
    USUARIO: 'camila.diaz',
    camila: 'camila.diaz',
    matias: 'matias.soto',
  };
  const dto = USUARIOS_DTO().find((u) => u.nombreUsuario === nombres[rol])!;
  TestBed.inject(SesionStore).abrir({ token: `token-${dto.nombreUsuario}`, expiraEn: '2099-01-01T00:00:00Z', usuario: aUsuario(dto) });
}

/**
 * Espera a que la promesa haga su petición y la devuelve sin responderla, para
 * revisar el método, la URL y el cuerpo antes de usar flush() o fallar().
 */
export async function peticionPendiente(metodo: string, url: string): Promise<TestRequest> {
  await esperar();
  return TestBed.inject(HttpTestingController).expectOne((r) => r.method === metodo && r.urlWithParams === url);
}
