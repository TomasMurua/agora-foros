import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthFacade } from '../../core/facades/auth.facade';
import { ForoFacade } from '../../core/facades/foro.facade';
import { ETIQUETA_ROL } from '../../core/models/usuario.model';
import { NotificacionService } from '../../core/services/notificacion.service';
import { Avatar } from '../../shared/components/avatar';
import { CampoError } from '../../shared/components/campo-error';
import { EstadoVacio } from '../../shared/components/estado-vacio';
import { Modal } from '../../shared/components/modal';
import { TemaCard } from '../../shared/components/tema-card';

/** Página contenedora: perfil de la persona con sesión iniciada. */
@Component({
  selector: 'app-perfil',
  imports: [RouterLink, DatePipe, ReactiveFormsModule, Avatar, TemaCard, EstadoVacio, Modal, CampoError],
  templateUrl: './perfil.html',
})
export class Perfil {
  protected readonly auth = inject(AuthFacade);
  protected readonly foro = inject(ForoFacade);
  private readonly notificaciones = inject(NotificacionService);
  private readonly router = inject(Router);

  protected readonly etiquetaRol = ETIQUETA_ROL;
  protected readonly usuario = this.auth.usuarioActual;
  /** Cantidad de temas y comentarios propios; los comentarios se cuentan en ms-foro. */
  protected readonly actividad = signal({ temas: 0, comentarios: 0 });
  protected readonly ultimosTemas = computed(() => this.foro.misTemas().slice(0, 4));

  protected readonly confirmandoEliminacion = signal(false);
  protected readonly enviado = signal(false);
  /** true mientras se espera la respuesta del backend; evita el doble envío. */
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly passwordEliminar = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required],
  });
  protected readonly formEliminar = new FormGroup({ password: this.passwordEliminar });

  constructor() {
    // Se vuelve a contar cuando cambia la sesión o cuando terminan de llegar los temas del foro.
    effect((alLimpiar) => {
      const u = this.usuario();
      this.foro.listo();
      if (!u) {
        this.actividad.set({ temas: 0, comentarios: 0 });
        return;
      }
      let vigente = true;
      alLimpiar(() => (vigente = false));
      void untracked(() => this.auth.actividadDe(u.id)).then((actividad) => {
        if (vigente) {
          this.actividad.set(actividad);
        }
      });
    });
  }

  protected abrirEliminacion(): void {
    this.passwordEliminar.reset();
    this.enviado.set(false);
    this.error.set(null);
    this.confirmandoEliminacion.set(true);
  }

  /** Para un ADMIN la fachada devuelve un error explicativo, que aparece en el modal. */
  protected async eliminarCuenta(): Promise<void> {
    this.enviado.set(true);
    this.passwordEliminar.markAsTouched();
    if (this.passwordEliminar.invalid || this.enviando()) {
      return;
    }
    this.enviando.set(true);
    const resultado = await this.auth
      .eliminarCuenta(this.passwordEliminar.value)
      .finally(() => this.enviando.set(false));
    if (!resultado.ok) {
      this.error.set(resultado.mensaje);
      return;
    }
    this.confirmandoEliminacion.set(false);
    this.notificaciones.exito(resultado.mensaje);
    void this.router.navigate(['/']);
  }
}
