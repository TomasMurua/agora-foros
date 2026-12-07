import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, numberAttribute, signal, untracked } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { AuthFacade } from '../../../core/facades/auth.facade';
import { ForoFacade } from '../../../core/facades/foro.facade';
import { ModeracionFacade } from '../../../core/facades/moderacion.facade';
import { Comentario } from '../../../core/models/foro.model';
import { DatosSancion, TipoContenido } from '../../../core/models/moderacion.model';
import { Resultado } from '../../../core/models/resultado.model';
import { colorAvatarPara } from '../../../core/models/usuario.model';
import { ConfirmacionService } from '../../../core/services/confirmacion.service';
import { NotificacionService } from '../../../core/services/notificacion.service';
import { LIMITES, sinSoloEspacios } from '../../../core/validators/agora.validators';
import { Avatar } from '../../../shared/components/avatar';
import { CampoError } from '../../../shared/components/campo-error';
import { Cargando } from '../../../shared/components/cargando';
import { ComentarioItem, PermisosComentario } from '../../../shared/components/comentario-item';
import { ContadorCaracteres } from '../../../shared/components/contador-caracteres';
import { DialogoMotivo } from '../../../shared/components/dialogo-motivo';
import { EstadoBadge } from '../../../shared/components/estado-badge';
import { EstadoVacio } from '../../../shared/components/estado-vacio';
import { PluralPipe } from '../../../shared/pipes/plural.pipe';
import { TiempoRelativoPipe } from '../../../shared/pipes/tiempo-relativo.pipe';

type AccionDialogo = 'reportar' | 'banear' | 'restaurar';

/** Estado de la carga del tema desde ms-foro. */
type EstadoCarga = 'cargando' | 'listo' | 'no-encontrado' | 'error';

interface Dialogo {
  accion: AccionDialogo;
  tipo: TipoContenido;
  id: number;
  contexto: string;
}

/** Página contenedora: detalle de un tema con sus comentarios y acciones según el rol. */
@Component({
  selector: 'app-detalle-tema',
  imports: [
    RouterLink,
    ReactiveFormsModule,
    DatePipe,
    TiempoRelativoPipe,
    Avatar,
    EstadoBadge,
    EstadoVacio,
    ComentarioItem,
    CampoError,
    Cargando,
    ContadorCaracteres,
    DialogoMotivo,
    PluralPipe,
  ],
  templateUrl: './detalle-tema.html',
})
export class DetalleTema {
  protected readonly foro = inject(ForoFacade);
  protected readonly auth = inject(AuthFacade);
  protected readonly moderacion = inject(ModeracionFacade);
  private readonly titulo = inject(Title);
  private readonly notificaciones = inject(NotificacionService);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly router = inject(Router);

  readonly id = input.required({ transform: numberAttribute });

  protected readonly tema = computed(() => this.foro.temaPorId(this.id()));
  protected readonly visible = computed(() => {
    const tema = this.tema();
    return !!tema && this.foro.puedeVerTema(tema);
  });
  protected readonly categoria = computed(() => {
    const tema = this.tema();
    return tema ? this.foro.categoriaPorId(tema.categoriaId) : undefined;
  });
  protected readonly comentarios = computed(() => this.foro.comentariosDeTema(this.id()));
  protected readonly comentariosVisibles = computed(
    () => this.comentarios().filter((c) => !c.baneado).length,
  );
  /** El color del avatar sale del nombre de usuario: no hace falta pedir la cuenta del autor. */
  protected readonly colorDe = colorAvatarPara;

  protected readonly estado = signal<EstadoCarga>('cargando');
  protected readonly mensajeError = signal('');
  protected readonly dialogo = signal<Dialogo | null>(null);
  protected readonly enviado = signal(false);
  /** true mientras se publica el comentario nuevo. */
  protected readonly enviando = signal(false);
  /** true mientras corre una acción sobre el tema o sus comentarios (cerrar, eliminar, reportar, banear...). */
  protected readonly procesando = signal(false);
  /** Número de la última carga pedida: si llega la respuesta de una anterior, se descarta. */
  private cargaActual = 0;
  protected readonly limites = LIMITES.comentario;
  protected readonly nuevoComentario = new FormControl('', {
    nonNullable: true,
    validators: [
      Validators.required,
      Validators.minLength(LIMITES.comentario.min),
      Validators.maxLength(LIMITES.comentario.max),
      sinSoloEspacios,
    ],
  });
  protected readonly formComentario = new FormGroup({ contenido: this.nuevoComentario });

  constructor() {
    // Al abrir el tema (o si cambia el id en la URL) se pide a ms-foro, que suma
    // la visita, junto con sus comentarios. Si cambia la sesión se pide de nuevo:
    // los temas y comentarios baneados solo le llegan a MODERADOR y ADMIN.
    effect(() => {
      const id = this.id();
      this.auth.rol();
      untracked(() => void this.cargar(id));
    });
    // La pestaña del navegador muestra el título del tema que se está leyendo.
    effect(() => {
      const tema = this.tema();
      if (tema && this.visible()) {
        this.titulo.setTitle(`${tema.titulo} | Ágora Foros`);
      }
    });
  }

  protected async cargar(id = this.id()): Promise<void> {
    const carga = ++this.cargaActual;
    this.estado.set('cargando');
    const resultado = await this.foro.abrirTema(id);
    if (carga !== this.cargaActual) {
      return;
    }
    if (resultado.ok) {
      this.estado.set('listo');
    } else if (resultado.noEncontrado) {
      this.estado.set('no-encontrado');
    } else {
      this.mensajeError.set(resultado.mensaje);
      this.estado.set('error');
    }
  }

  private textoComentarios(): string {
    const cantidad = this.comentarios().length;
    if (cantidad === 0) {
      return '';
    }
    return cantidad === 1 ? ' junto con su comentario' : ` junto con sus ${cantidad} comentarios`;
  }

  protected permisosDe(comentario: Comentario): PermisosComentario {
    const autenticado = this.auth.estaAutenticado();
    return {
      editar: this.foro.puedeEditarComentario(comentario),
      eliminar: this.foro.puedeEliminarComentario(comentario),
      reportar: autenticado && !this.foro.esAutor(comentario) && !comentario.baneado,
      moderar: this.auth.esModerador(),
    };
  }

  protected async comentar(): Promise<void> {
    this.enviado.set(true);
    this.nuevoComentario.markAsTouched();
    if (this.nuevoComentario.invalid || this.enviando()) {
      return;
    }
    this.enviando.set(true);
    try {
      const resultado = await this.foro.comentar(this.id(), this.nuevoComentario.value);
      if (this.notificaciones.resultado(resultado)) {
        this.nuevoComentario.reset();
        this.enviado.set(false);
      }
    } finally {
      this.enviando.set(false);
    }
  }

  protected async editarComentario(id: number, contenido: string): Promise<void> {
    this.notificaciones.resultado(await this.foro.editarComentario(id, contenido));
  }

  protected async eliminarComentario(comentario: Comentario): Promise<void> {
    const ok = await this.confirmacion.confirmar({
      titulo: 'Eliminar comentario',
      mensaje: `Vas a eliminar el comentario de ${comentario.autor}. Esta acción no se puede deshacer.`,
      textoConfirmar: 'Eliminar',
      peligro: true,
    });
    if (ok) {
      await this.procesar(() => this.foro.eliminarComentario(comentario.id));
    }
  }

  protected async alternarEstado(): Promise<void> {
    await this.procesar(() => this.foro.alternarEstadoTema(this.id()));
  }

  protected async eliminarTema(): Promise<void> {
    const tema = this.tema();
    if (!tema || this.procesando()) {
      return;
    }
    const ok = await this.confirmacion.confirmar({
      titulo: 'Eliminar tema',
      mensaje: `Vas a eliminar "${tema.titulo}"${this.textoComentarios()}. Esta acción no se puede deshacer.`,
      textoConfirmar: 'Eliminar tema',
      peligro: true,
    });
    if (ok && (await this.procesar(() => this.foro.eliminarTema(tema.id)))) {
      void this.router.navigate(['/explorar']);
    }
  }

  protected abrirDialogo(accion: AccionDialogo, tipo: TipoContenido, id: number, contexto: string): void {
    if (accion === 'reportar' && this.moderacion.yaReportado(tipo, id)) {
      this.notificaciones.info('Ya reportaste este contenido. El equipo de moderación lo está revisando.');
      return;
    }
    this.dialogo.set({ accion, tipo, id, contexto });
  }

  protected async confirmarDialogo(datos: DatosSancion): Promise<void> {
    const d = this.dialogo();
    if (!d) {
      return;
    }
    const ok = await this.procesar(() => {
      switch (d.accion) {
        case 'reportar':
          return this.moderacion.reportar({
            tipoContenido: d.tipo,
            contenidoId: d.id,
            normaId: datos.normaId ?? 0,
            motivo: datos.motivo,
          });
        case 'banear':
          return this.moderacion.banear(d.tipo, d.id, datos);
        default:
          return this.moderacion.restaurar(d.tipo, d.id, datos.motivo);
      }
    });
    // Si la persona cerró el diálogo mientras esperaba, no se toca el que esté abierto ahora.
    if (ok && this.dialogo() === d) {
      this.dialogo.set(null);
    }
  }

  /**
   * Ejecuta una operación de las fachadas con los botones deshabilitados
   * (evita el doble envío), muestra su mensaje y devuelve si salió bien.
   */
  private async procesar(operacion: () => Promise<Resultado<unknown>>): Promise<boolean> {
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

  protected tituloDialogo(d: Dialogo): string {
    const objeto = d.tipo === 'TEMA' ? 'tema' : 'comentario';
    switch (d.accion) {
      case 'reportar':
        return `Reportar ${objeto}`;
      case 'banear':
        return `Banear ${objeto}`;
      default:
        return `Restaurar ${objeto}`;
    }
  }
}
