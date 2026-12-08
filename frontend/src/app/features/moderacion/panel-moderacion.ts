import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthFacade } from '../../core/facades/auth.facade';
import { ForoFacade } from '../../core/facades/foro.facade';
import { ModeracionFacade, ReporteDetallado } from '../../core/facades/moderacion.facade';
import { Tema } from '../../core/models/foro.model';
import { DatosSancion, TipoContenido } from '../../core/models/moderacion.model';
import { Resultado } from '../../core/models/resultado.model';
import { ETIQUETA_ROL } from '../../core/models/usuario.model';
import { ConfirmacionService } from '../../core/services/confirmacion.service';
import { NotificacionService } from '../../core/services/notificacion.service';
import { Avatar } from '../../shared/components/avatar';
import { DialogoMotivo } from '../../shared/components/dialogo-motivo';
import { EstadoBadge } from '../../shared/components/estado-badge';
import { EstadoVacio } from '../../shared/components/estado-vacio';
import { TiempoRelativoPipe } from '../../shared/pipes/tiempo-relativo.pipe';

type Pestana = 'reportes' | 'contenido' | 'usuarios';

interface DialogoModeracion {
  accion: 'sancionar' | 'banear' | 'restaurar';
  tipo: TipoContenido;
  contenidoId: number;
  reporteId?: number;
  normaId?: number;
  contexto: string;
}

/** Página contenedora: panel del equipo de moderación (MODERADOR y ADMIN). */
@Component({
  selector: 'app-panel-moderacion',
  imports: [RouterLink, DatePipe, TiempoRelativoPipe, Avatar, EstadoBadge, EstadoVacio, DialogoMotivo],
  templateUrl: './panel-moderacion.html',
})
export class PanelModeracion implements OnInit {
  protected readonly moderacion = inject(ModeracionFacade);
  protected readonly foro = inject(ForoFacade);
  protected readonly auth = inject(AuthFacade);
  private readonly notificaciones = inject(NotificacionService);
  private readonly confirmacion = inject(ConfirmacionService);

  protected readonly etiquetaRol = ETIQUETA_ROL;
  protected readonly pestana = signal<Pestana>('reportes');
  protected readonly dialogo = signal<DialogoModeracion | null>(null);

  /** true mientras se piden los datos del panel. */
  protected readonly cargando = signal(true);
  /** Mensaje del último intento de carga fallido, o null. */
  protected readonly errorCarga = signal<string | null>(null);
  /** true mientras corre una acción de moderación; evita enviar dos veces la misma. */
  protected readonly procesando = signal(false);

  protected readonly pestanas = computed(() => [
    { id: 'reportes' as const, nombre: 'Reportes', icono: 'flag', conteo: this.moderacion.cantidadPendientes() },
    { id: 'contenido' as const, nombre: 'Contenido', icono: 'collection', conteo: this.moderacion.temasBaneados().length + this.moderacion.comentariosBaneados().length },
    { id: 'usuarios' as const, nombre: 'Usuarios', icono: 'people', conteo: this.moderacion.usuarios().length },
  ]);

  ngOnInit(): void {
    void this.cargar();
  }

  /** Pide reportes, sanciones, comentarios y cuentas. También lo usa el botón "Reintentar". */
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

  protected tituloTema(temaId: number): string {
    return this.foro.temaPorId(temaId)?.titulo ?? 'Tema eliminado';
  }

  protected sancionar(r: ReporteDetallado): void {
    this.dialogo.set({
      accion: 'sancionar',
      tipo: r.reporte.tipoContenido,
      contenidoId: r.reporte.contenidoId,
      reporteId: r.reporte.id,
      // Si la norma citada se desactivó después del reporte, el moderador elige otra.
      normaId: r.norma?.activa ? r.reporte.normaId : undefined,
      contexto: r.extracto,
    });
  }

  protected async descartar(r: ReporteDetallado): Promise<void> {
    const ok = await this.confirmacion.confirmar({
      titulo: 'Descartar reporte',
      mensaje: `El contenido "${r.extracto}" seguirá publicado y el reporte quedará cerrado como descartado.`,
      textoConfirmar: 'Descartar reporte',
    });
    if (ok) {
      await this.ejecutar(() =>
        this.moderacion.descartarReporte(r.reporte.id, 'Revisado: el contenido no infringe las normas.'),
      );
    }
  }

  protected banearTema(tema: Tema): void {
    this.dialogo.set({ accion: 'banear', tipo: 'TEMA', contenidoId: tema.id, contexto: tema.titulo });
  }

  protected restaurar(tipo: TipoContenido, contenidoId: number, contexto: string): void {
    this.dialogo.set({ accion: 'restaurar', tipo, contenidoId, contexto });
  }

  protected async alternarEstado(tema: Tema): Promise<void> {
    await this.ejecutar(() => this.foro.alternarEstadoTema(tema.id));
  }

  protected async eliminarTema(tema: Tema): Promise<void> {
    const ok = await this.confirmacion.confirmar({
      titulo: 'Eliminar tema',
      mensaje: `Vas a eliminar "${tema.titulo}" y todos sus comentarios. Esta acción no se puede deshacer.`,
      textoConfirmar: 'Eliminar tema',
      peligro: true,
    });
    if (ok) {
      await this.ejecutar(() => this.foro.eliminarTema(tema.id));
    }
  }

  protected async eliminarComentario(id: number): Promise<void> {
    const ok = await this.confirmacion.confirmar({
      titulo: 'Eliminar comentario',
      mensaje: 'El comentario se borrará de forma definitiva.',
      textoConfirmar: 'Eliminar',
      peligro: true,
    });
    if (ok) {
      await this.ejecutar(() => this.foro.eliminarComentario(id));
    }
  }

  protected async confirmarDialogo(datos: DatosSancion): Promise<void> {
    const d = this.dialogo();
    if (!d) {
      return;
    }
    const ok = await this.ejecutar(() =>
      d.accion === 'sancionar'
        ? this.moderacion.sancionarReporte(d.reporteId!, datos)
        : d.accion === 'banear'
          ? this.moderacion.banear(d.tipo, d.contenidoId, datos)
          : this.moderacion.restaurar(d.tipo, d.contenidoId, datos.motivo),
    );
    if (ok) {
      this.dialogo.set(null);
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
