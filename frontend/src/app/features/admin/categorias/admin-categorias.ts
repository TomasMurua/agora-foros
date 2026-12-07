import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { AdminFacade, iconoDeCategoria } from '../../../core/facades/admin.facade';
import { ForoFacade } from '../../../core/facades/foro.facade';
import { Categoria } from '../../../core/models/foro.model';
import { Resultado } from '../../../core/models/resultado.model';
import { ConfirmacionService } from '../../../core/services/confirmacion.service';
import { NotificacionService } from '../../../core/services/notificacion.service';
import { LIMITES, sinSoloEspacios, valorUnico } from '../../../core/validators/agora.validators';
import { CampoError } from '../../../shared/components/campo-error';
import { ContadorCaracteres } from '../../../shared/components/contador-caracteres';
import { plural } from '../../../core/utils/plural';
import { PluralPipe } from '../../../shared/pipes/plural.pipe';

/** Página contenedora: CRUD de categorías del foro. */
@Component({
  selector: 'app-admin-categorias',
  imports: [ReactiveFormsModule, CampoError, ContadorCaracteres, PluralPipe],
  templateUrl: './admin-categorias.html',
})
export class AdminCategorias {
  protected readonly admin = inject(AdminFacade);
  protected readonly foro = inject(ForoFacade);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly notificaciones = inject(NotificacionService);

  protected readonly limites = LIMITES;
  protected readonly editandoId = signal<number | null>(null);
  protected readonly enviado = signal(false);
  /** true mientras se guarda o elimina; evita enviar dos veces el formulario. */
  protected readonly procesando = signal(false);

  protected readonly form = new FormGroup({
    nombre: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.minLength(LIMITES.nombreCategoria.min),
        Validators.maxLength(LIMITES.nombreCategoria.max),
        sinSoloEspacios,
        valorUnico((v) => this.admin.existeCategoria(v, this.editandoId())),
      ],
    }),
    descripcion: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(LIMITES.descripcion.max)],
    }),
  });

  private readonly nombre = toSignal(this.form.controls.nombre.valueChanges, {
    initialValue: this.form.controls.nombre.value,
  });

  /** Ícono que tendrá la categoría: se calcula del nombre mientras se escribe. */
  protected readonly iconoVistaPrevia = computed(() => iconoDeCategoria(this.nombre()));

  protected invalido(campo: keyof typeof this.form.controls): boolean {
    const c = this.form.controls[campo];
    return c.invalid && (c.touched || this.enviado());
  }

  protected editar(categoria: Categoria): void {
    this.editandoId.set(categoria.id);
    this.enviado.set(false);
    this.form.reset({ nombre: categoria.nombre, descripcion: categoria.descripcion });
  }

  protected cancelar(): void {
    this.editandoId.set(null);
    this.enviado.set(false);
    this.form.reset();
  }

  protected async guardar(): Promise<void> {
    this.enviado.set(true);
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      return;
    }
    const id = this.editandoId();
    const datos = this.form.getRawValue();
    const ok = await this.ejecutar(() =>
      id ? this.admin.editarCategoria(id, datos) : this.admin.crearCategoria(datos),
    );
    if (ok) {
      this.cancelar();
    }
  }

  protected async eliminar(categoria: Categoria): Promise<void> {
    const temas = this.admin.temasDeCategoria(categoria.id);
    if (temas > 0) {
      this.notificaciones.error(`"${categoria.nombre}" tiene ${plural(temas, 'tema', 'temas')}. Solo se eliminan categorías vacías.`);
      return;
    }
    const ok = await this.confirmacion.confirmar({
      titulo: 'Eliminar categoría',
      mensaje: `Vas a eliminar la categoría "${categoria.nombre}". Esta acción no se puede deshacer.`,
      textoConfirmar: 'Eliminar',
      peligro: true,
    });
    if (ok && (await this.ejecutar(() => this.admin.eliminarCategoria(categoria.id)))) {
      if (this.editandoId() === categoria.id) {
        this.cancelar();
      }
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
