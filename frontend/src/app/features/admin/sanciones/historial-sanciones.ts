import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ModeracionFacade } from '../../../core/facades/moderacion.facade';
import { AccionSancion, TipoContenido } from '../../../core/models/moderacion.model';
import { Resultado } from '../../../core/models/resultado.model';
import { ConfirmacionService } from '../../../core/services/confirmacion.service';
import { NotificacionService } from '../../../core/services/notificacion.service';
import { LIMITES, sinSoloEspacios } from '../../../core/validators/agora.validators';
import { CampoError } from '../../../shared/components/campo-error';
import { EstadoVacio } from '../../../shared/components/estado-vacio';

/** Página contenedora: historial de sanciones (BANEAR y RESTAURAR). */
@Component({
  selector: 'app-historial-sanciones',
  imports: [DatePipe, RouterLink, EstadoVacio, ReactiveFormsModule, CampoError],
  template: `
    <div class="d-flex flex-wrap gap-2 align-items-center mb-3">
      <span class="small texto-suave me-2">Filtrar:</span>
      <div class="btn-group btn-group-sm" role="group" aria-label="Filtrar por acción">
        @for (a of acciones; track a.valor) {
          <button type="button" class="btn btn-outline-secondary" [class.active]="accion() === a.valor" [attr.aria-pressed]="accion() === a.valor" (click)="accion.set(a.valor)">{{ a.nombre }}</button>
        }
      </div>
      <div class="btn-group btn-group-sm" role="group" aria-label="Filtrar por tipo de contenido">
        @for (t of tipos; track t.valor) {
          <button type="button" class="btn btn-outline-secondary" [class.active]="tipo() === t.valor" [attr.aria-pressed]="tipo() === t.valor" (click)="tipo.set(t.valor)">{{ t.nombre }}</button>
        }
      </div>
    </div>
    @if (cargando()) {
      <div class="d-flex justify-content-center align-items-center gap-2 py-5 texto-suave" role="status">
        <span class="spinner-border spinner-border-sm" aria-hidden="true"></span>
        Cargando el historial...
      </div>
    } @else if (errorCarga(); as error) {
      <app-estado-vacio titulo="No se pudo cargar el historial" [texto]="error">
        <button type="button" class="btn btn-primary" (click)="cargar()"><i class="bi bi-arrow-clockwise" aria-hidden="true"></i> Reintentar</button>
      </app-estado-vacio>
    } @else if (lista().length) {
      <ol class="linea-tiempo">
        @for (s of lista(); track s.sancion.id) {
          <li [class.restaurar]="s.sancion.accion === 'RESTAURAR'">
            <div class="panel">
              <div class="d-flex flex-wrap gap-2 align-items-center mb-1">
                <span class="badge" [class.text-bg-danger]="s.sancion.accion === 'BANEAR'" [class.text-bg-success]="s.sancion.accion === 'RESTAURAR'">
                  {{ s.sancion.accion === 'BANEAR' ? 'Baneo' : 'Restauración' }}
                </span>
                <span class="badge text-bg-light borde-suave">{{ s.sancion.tipoContenido === 'TEMA' ? 'Tema' : 'Comentario' }} #{{ s.sancion.contenidoId }}</span>
                @if (s.norma; as n) {
                  <span class="badge gravedad" [class]="'badge gravedad gravedad-' + n.gravedad.toLowerCase()">{{ n.codigo }} · {{ n.titulo }}</span>
                } @else if (s.sancion.norma) {
                  <span class="badge text-bg-light borde-suave">{{ s.sancion.norma }}</span>
                }
                <time class="ms-auto small texto-suave" [attr.datetime]="s.sancion.fecha">{{ s.sancion.fecha | date: 'd MMM y, HH:mm' }}</time>
              </div>
              <p class="mb-1 fw-semibold">
                @if (s.temaId) {
                  <a [routerLink]="['/temas', s.temaId]">{{ s.extracto }}</a>
                } @else {
                  {{ s.extracto }}
                }
              </p>
              @if (editando() === s.sancion.id) {
                <form class="mt-2" [formGroup]="formMotivo" (ngSubmit)="guardarMotivo(s.sancion.id)" novalidate>
                  <label class="form-label small" [for]="'motivo-' + s.sancion.id">Motivo corregido</label>
                  <textarea class="form-control form-control-sm" rows="2" [id]="'motivo-' + s.sancion.id" formControlName="motivo"
                    required [attr.minlength]="limites.min" [attr.maxlength]="limites.max"
                    [class.is-invalid]="formMotivo.controls.motivo.invalid && formMotivo.controls.motivo.touched"></textarea>
                  <app-campo-error [control]="formMotivo.controls.motivo"/>
                  <div class="d-flex gap-2 mt-2">
                    <button type="submit" class="btn btn-sm btn-primary" [disabled]="procesando()">
                      @if (procesando()) {
                        <span class="spinner-border spinner-border-sm" aria-hidden="true"></span>
                      }
                      Guardar
                    </button>
                    <button type="button" class="btn btn-sm btn-outline-secondary" [disabled]="procesando()" (click)="editando.set(null)">Cancelar</button>
                  </div>
                </form>
              } @else {
                <p class="small mb-0"><span class="texto-suave">Motivo:</span> {{ s.sancion.motivo }} · <span class="texto-suave">por</span> {{ s.sancion.moderador }}</p>
                <div class="d-flex gap-2 mt-2">
                  <button type="button" class="btn btn-sm btn-link px-0" [disabled]="procesando()" (click)="editar(s.sancion.id, s.sancion.motivo)"><i class="bi bi-pencil" aria-hidden="true"></i> Corregir motivo</button>
                  <button type="button" class="btn btn-sm btn-link text-danger" [disabled]="procesando()" (click)="eliminar(s.sancion.id)"><i class="bi bi-trash" aria-hidden="true"></i> Borrar del historial</button>
                </div>
              }
            </div>
          </li>
        }
      </ol>
    } @else {
      <app-estado-vacio titulo="No hay sanciones con esos filtros" />
    }
  `,
})
export class HistorialSanciones implements OnInit {
  protected readonly moderacion = inject(ModeracionFacade);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly notificaciones = inject(NotificacionService);
  protected readonly limites = LIMITES.motivo;
  protected readonly editando = signal<number | null>(null);
  /** true mientras se piden las sanciones y el contenido que citan. */
  protected readonly cargando = signal(true);
  /** Mensaje del último intento de carga fallido, o null. */
  protected readonly errorCarga = signal<string | null>(null);
  /** true mientras se corrige o borra una sanción; evita enviar dos veces la misma acción. */
  protected readonly procesando = signal(false);
  protected readonly formMotivo = new FormGroup({
    motivo: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(LIMITES.motivo.min), Validators.maxLength(LIMITES.motivo.max), sinSoloEspacios],
    }),
  });
  protected readonly accion = signal<AccionSancion | ''>('');
  protected readonly tipo = signal<TipoContenido | ''>('');
  protected readonly acciones: { valor: AccionSancion | ''; nombre: string }[] = [
    { valor: '', nombre: 'Todas' },
    { valor: 'BANEAR', nombre: 'Baneos' },
    { valor: 'RESTAURAR', nombre: 'Restauraciones' },
  ];
  protected readonly tipos: { valor: TipoContenido | ''; nombre: string }[] = [
    { valor: '', nombre: 'Todo' },
    { valor: 'TEMA', nombre: 'Temas' },
    { valor: 'COMENTARIO', nombre: 'Comentarios' },
  ];

  protected readonly lista = computed(() =>
    this.moderacion
      .sanciones()
      .filter((s) => (!this.accion() || s.sancion.accion === this.accion()) && (!this.tipo() || s.sancion.tipoContenido === this.tipo())),
  );

  ngOnInit(): void {
    void this.cargar();
  }

  /**
   * Las sanciones ya llegan al abrir la aplicación, pero los extractos necesitan
   * el texto de los comentarios: el panel de moderación trae ambos. También lo
   * usa el botón "Reintentar".
   */
  protected async cargar(): Promise<void> {
    this.cargando.set(true);
    this.errorCarga.set(null);
    const resultado = await this.moderacion.cargarPanel();
    this.cargando.set(false);
    if (!resultado.ok) {
      this.errorCarga.set(resultado.mensaje);
      this.notificaciones.error(resultado.mensaje);
    }
  }

  protected editar(id: number, motivo: string): void {
    this.formMotivo.reset({ motivo });
    this.editando.set(id);
  }

  protected async guardarMotivo(id: number): Promise<void> {
    if (this.formMotivo.invalid) {
      this.formMotivo.markAllAsTouched();
      return;
    }
    const motivo = this.formMotivo.controls.motivo.value;
    if (await this.ejecutar(() => this.moderacion.corregirSancion(id, motivo))) {
      this.editando.set(null);
    }
  }

  protected async eliminar(id: number): Promise<void> {
    const ok = await this.confirmacion.confirmar({
      titulo: 'Borrar del historial',
      mensaje: 'El registro sale del historial, pero el contenido queda como está: si estaba baneado, sigue baneado.',
      textoConfirmar: 'Borrar',
      peligro: true,
    });
    if (ok) {
      await this.ejecutar(() => this.moderacion.eliminarSancion(id));
    }
  }

  /** Corre una operación de la fachada, muestra su mensaje y bloquea los botones mientras espera. */
  private async ejecutar(operacion: () => Promise<Resultado<unknown>>): Promise<boolean> {
    if (this.procesando()) {
      return false;
    }
    this.procesando.set(true);
    try {
      return this.notificaciones.resultado(await operacion());
    } finally {
      this.procesando.set(false);
    }
  }
}
