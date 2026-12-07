import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ForoFacade } from '../../../core/facades/foro.facade';
import { NotificacionService } from '../../../core/services/notificacion.service';
import { LIMITES, sinSoloEspacios } from '../../../core/validators/agora.validators';
import { CampoError } from '../../../shared/components/campo-error';
import { Cargando } from '../../../shared/components/cargando';
import { ContadorCaracteres } from '../../../shared/components/contador-caracteres';

/** Página contenedora: publicar un tema nuevo o editar uno propio (misma pantalla). */
@Component({
  selector: 'app-tema-form',
  imports: [ReactiveFormsModule, RouterLink, CampoError, Cargando, ContadorCaracteres],
  templateUrl: './tema-form.html',
})
export class TemaForm {
  protected readonly foro = inject(ForoFacade);
  private readonly notificaciones = inject(NotificacionService);
  private readonly router = inject(Router);

  /** :id de la ruta al editar. */
  readonly id = input<string | undefined>(undefined);
  /** ?categoria= para preseleccionar la categoría al publicar. */
  readonly categoria = input<string | undefined>(undefined);

  protected readonly modoEdicion = computed(() => !!this.id());
  protected readonly enviado = signal(false);
  /** true mientras se espera la respuesta de ms-foro al publicar o guardar. */
  protected readonly guardando = signal(false);
  /** true cuando el formulario ya tiene sus datos iniciales y se puede mostrar. */
  protected readonly preparado = signal(false);
  private prellenado = false;
  protected readonly limitesTitulo = LIMITES.tituloTema;
  protected readonly limitesContenido = LIMITES.contenidoTema;

  protected readonly form = new FormGroup({
    titulo: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.minLength(LIMITES.tituloTema.min),
        Validators.maxLength(LIMITES.tituloTema.max),
        sinSoloEspacios,
      ],
    }),
    categoriaId: new FormControl<number | null>(null, { validators: [Validators.required] }),
    contenido: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.minLength(LIMITES.contenidoTema.min),
        Validators.maxLength(LIMITES.contenidoTema.max),
        sinSoloEspacios,
      ],
    }),
  });

  constructor() {
    // Si se entra directo por la URL, las categorías y los temas pueden no haber
    // llegado todavía: se espera a foro.listo() y el formulario se llena una sola vez.
    effect(() => {
      if (this.foro.listo() && !this.prellenado) {
        this.prellenado = true;
        untracked(() => this.prellenar());
      }
    });
  }

  private prellenar(): void {
    if (this.modoEdicion()) {
      const tema = this.foro.temaPorId(Number(this.id()));
      if (!tema) {
        this.notificaciones.error('El tema no existe.');
        void this.router.navigate(['/explorar']);
        return;
      }
      if (!this.foro.puedeEditarTema(tema)) {
        this.notificaciones.error('Solo el autor puede editar este tema.');
        void this.router.navigate(['/temas', tema.id]);
        return;
      }
      this.form.setValue({ titulo: tema.titulo, categoriaId: tema.categoriaId, contenido: tema.contenido });
    } else {
      const categoriaId = Number(this.categoria());
      if (this.foro.categoriaPorId(categoriaId)) {
        this.form.controls.categoriaId.setValue(categoriaId);
      }
    }
    this.preparado.set(true);
  }

  protected invalido(campo: keyof typeof this.form.controls): boolean {
    const c = this.form.controls[campo];
    return c.invalid && (c.touched || this.enviado());
  }

  protected async guardar(): Promise<void> {
    if (this.guardando()) {
      return;
    }
    this.enviado.set(true);
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      this.notificaciones.error('Revisa los campos marcados antes de publicar.');
      return;
    }
    const valores = this.form.getRawValue();
    const datos = { ...valores, categoriaId: valores.categoriaId! };
    this.guardando.set(true);
    try {
      const resultado = this.modoEdicion()
        ? await this.foro.editarTema(Number(this.id()), datos)
        : await this.foro.publicarTema(datos);
      if (this.notificaciones.resultado(resultado) && resultado.dato) {
        void this.router.navigate(['/temas', resultado.dato.id]);
      }
    } finally {
      this.guardando.set(false);
    }
  }
}
