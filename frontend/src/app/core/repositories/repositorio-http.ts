import { HttpClient, HttpParams } from '@angular/common/http';
import { Signal, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from '../api/api';

/** Valores aceptados como parámetros de consulta (?clave=valor). Los null/undefined se omiten. */
export type Parametros = Record<string, string | number | boolean | null | undefined>;

/**
 * Patrón Repository + Observer.
 *
 * Clase base de los repositorios. Cada uno habla con un microservicio por
 * HTTP y guarda en un signal la última lista que recibió: ese signal es el
 * "sujeto" observable. Después de crear, actualizar o eliminar en el backend,
 * el repositorio reemplaza el arreglo (nunca lo muta) y todas las vistas que
 * lo leen, con computed() en las fachadas o directo en las plantillas, se
 * recalculan solas. Fuera del repositorio nadie puede escribir el arreglo.
 *
 * Los métodos devuelven promesas para que las fachadas usen async/await. Si el
 * backend responde con error, la promesa se rechaza con el HttpErrorResponse y
 * la caché no cambia.
 */
export abstract class RepositorioHttp<T extends { id: number }> {
  protected readonly http = inject(HttpClient);
  private readonly api = inject(API_URL);

  private readonly estado = signal<T[]>([]);
  private readonly listo = signal(false);

  /** Lista observable, de solo lectura. */
  readonly todos: Signal<T[]> = this.estado.asReadonly();
  /** true desde que llegó la primera lista completa del backend. */
  readonly cargado: Signal<boolean> = this.listo.asReadonly();

  buscarPorId(id: number): T | undefined {
    return this.estado().find((item) => item.id === id);
  }

  /** Olvida lo que había en caché, por ejemplo al cerrar sesión. */
  vaciar(): void {
    this.estado.set([]);
    this.listo.set(false);
  }

  protected reemplazarTodos(items: T[]): T[] {
    this.estado.set(items);
    this.listo.set(true);
    return items;
  }

  /** Agrega el registro o reemplaza el que tenga el mismo id. */
  protected guardarEnCache(item: T): T {
    this.estado.update((items) =>
      items.some((i) => i.id === item.id) ? items.map((i) => (i.id === item.id ? item : i)) : [...items, item],
    );
    return item;
  }

  protected quitarDeCache(id: number): void {
    this.quitarDeCacheDonde((item) => item.id === id);
  }

  protected quitarDeCacheDonde(condicion: (item: T) => boolean): void {
    this.estado.update((items) => items.filter((item) => !condicion(item)));
  }

  protected get<R>(ruta: string, parametros?: Parametros): Promise<R> {
    return firstValueFrom(this.http.get<R>(this.url(ruta), { params: this.params(parametros) }));
  }

  protected post<R>(ruta: string, cuerpo: unknown): Promise<R> {
    return firstValueFrom(this.http.post<R>(this.url(ruta), cuerpo));
  }

  protected put<R>(ruta: string, cuerpo: unknown): Promise<R> {
    return firstValueFrom(this.http.put<R>(this.url(ruta), cuerpo));
  }

  protected delete(ruta: string): Promise<unknown> {
    return firstValueFrom(this.http.delete(this.url(ruta)));
  }

  private url(ruta: string): string {
    return `${this.api}${ruta}`;
  }

  private params(parametros?: Parametros): HttpParams {
    let params = new HttpParams();
    for (const [clave, valor] of Object.entries(parametros ?? {})) {
      if (valor !== null && valor !== undefined && valor !== '') {
        params = params.set(clave, String(valor));
      }
    }
    return params;
  }
}
