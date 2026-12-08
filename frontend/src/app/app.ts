import { Component, computed, effect, inject, untracked } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AuthFacade } from './core/facades/auth.facade';
import { ForoFacade } from './core/facades/foro.facade';
import { ModeracionFacade } from './core/facades/moderacion.facade';
import { NotificacionService } from './core/services/notificacion.service';
import { Navbar } from './layout/navbar';
import { Pie } from './layout/pie';
import { ContenedorAvisos } from './shared/components/contenedor-avisos';
import { DialogoConfirmacion } from './shared/components/dialogo-confirmacion';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Navbar, Pie, ContenedorAvisos, DialogoConfirmacion],
  template: `
    <a class="saltar-contenido" href="#contenido">Saltar al contenido</a>
    <app-navbar />
    <main id="contenido" class="principal" tabindex="-1">
      @if (foro.errorCarga(); as error) {
        <div class="container pt-3">
          <div class="alert alert-warning d-flex flex-wrap align-items-center gap-2 mb-0" role="alert">
            <i class="bi bi-wifi-off" aria-hidden="true"></i>
            <span class="me-auto">No pudimos cargar el foro. {{ error }}</span>
            <button type="button" class="btn btn-sm btn-outline-dark" (click)="cargarDatos(false)">Reintentar</button>
          </div>
        </div>
      }
      <router-outlet />
    </main>
    <app-pie />
    <app-contenedor-avisos />
    <app-dialogo-confirmacion />
  `,
})
export class App {
  private readonly auth = inject(AuthFacade);
  protected readonly foro = inject(ForoFacade);
  private readonly moderacion = inject(ModeracionFacade);
  private readonly notificaciones = inject(NotificacionService);

  /** Id de la cuenta con sesión. Es un computed: editar el perfil no lo cambia y no recarga nada. */
  private readonly cuenta = computed(() => this.auth.usuarioActual()?.id ?? null);

  constructor() {
    // Patrón Observer: al abrir la aplicación y cada vez que cambia la sesión
    // (login, logout, token vencido, otra cuenta) se vuelven a pedir los datos,
    // porque los microservicios responden distinto según quién consulta.
    effect(() => {
      this.auth.rol();
      this.cuenta();
      untracked(() => void this.cargarDatos(true));
    });
  }

  protected async cargarDatos(cambioDeSesion: boolean): Promise<void> {
    const [foro, moderacion] = await Promise.all([this.foro.recargar(cambioDeSesion), this.moderacion.recargar()]);
    const error = [foro, moderacion].find((r) => !r.ok);
    if (error) {
      this.notificaciones.error(error.mensaje);
    }
  }
}
