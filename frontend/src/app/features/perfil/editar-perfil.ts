import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthFacade } from '../../core/facades/auth.facade';
import { colorAvatarPara } from '../../core/models/usuario.model';
import { NotificacionService } from '../../core/services/notificacion.service';
import {
  LIMITES,
  PATRONES,
  camposIguales,
  correoValido,
  nombrePersonaValido,
  passwordSegura,
} from '../../core/validators/agora.validators';
import { Avatar } from '../../shared/components/avatar';
import { CampoError } from '../../shared/components/campo-error';
import { ChecklistPassword } from '../../shared/components/checklist-password';

/** Página contenedora: modificar los datos del perfil y cambiar la contraseña. */
@Component({
  selector: 'app-editar-perfil',
  imports: [ReactiveFormsModule, RouterLink, Avatar, CampoError, ChecklistPassword],
  templateUrl: './editar-perfil.html',
})
export class EditarPerfil {
  protected readonly auth = inject(AuthFacade);
  private readonly notificaciones = inject(NotificacionService);

  protected readonly limites = LIMITES;
  protected readonly patrones = PATRONES;
  protected readonly enviadoDatos = signal(false);
  protected readonly enviadoPassword = signal(false);
  /** true mientras se espera la respuesta del backend; evitan el doble envío de cada formulario. */
  protected readonly enviandoDatos = signal(false);
  protected readonly enviandoPassword = signal(false);
  protected readonly errorPassword = signal<string | null>(null);

  private readonly usuario = this.auth.usuarioActual()!;

  /** El color del avatar sale del nombre de usuario, que no cambia, así que no se edita. */
  protected readonly colorAvatar = this.usuario.colorAvatar || colorAvatarPara(this.usuario.nombreUsuario);

  protected readonly formDatos = new FormGroup({
    nombreCompleto: new FormControl(this.usuario.nombreCompleto, {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.minLength(LIMITES.nombrePersona.min),
        Validators.maxLength(LIMITES.nombrePersona.max),
        nombrePersonaValido,
      ],
    }),
    correo: new FormControl(this.usuario.correo, {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.maxLength(LIMITES.correo.max),
        correoValido,
      ],
    }),
  });

  protected readonly formPassword = new FormGroup(
    {
      actual: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
      nueva: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, passwordSegura(() => this.usuario.nombreUsuario)],
      }),
      confirmacion: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    },
    { validators: [camposIguales('nueva', 'confirmacion')] },
  );

  protected invalidoDatos(campo: keyof typeof this.formDatos.controls): boolean {
    const c = this.formDatos.controls[campo];
    return c.invalid && (c.touched || this.enviadoDatos());
  }

  protected invalidoPassword(campo: keyof typeof this.formPassword.controls): boolean {
    const c = this.formPassword.controls[campo];
    return c.invalid && (c.touched || this.enviadoPassword());
  }

  /** Si el correo ya lo usa otra cuenta, ms-usuarios responde 409 y el mensaje aparece como aviso de error. */
  protected async guardarDatos(): Promise<void> {
    this.enviadoDatos.set(true);
    this.formDatos.markAllAsTouched();
    if (this.formDatos.invalid || this.enviandoDatos()) {
      return;
    }
    this.enviandoDatos.set(true);
    const resultado = await this.auth
      .actualizarPerfil(this.formDatos.getRawValue())
      .finally(() => this.enviandoDatos.set(false));
    if (this.notificaciones.resultado(resultado)) {
      this.formDatos.markAsPristine();
      this.enviadoDatos.set(false);
    }
  }

  protected async cambiarPassword(): Promise<void> {
    this.enviadoPassword.set(true);
    this.formPassword.markAllAsTouched();
    if (this.formPassword.invalid || this.enviandoPassword()) {
      return;
    }
    const { actual, nueva } = this.formPassword.getRawValue();
    this.enviandoPassword.set(true);
    const resultado = await this.auth
      .cambiarPassword(actual, nueva)
      .finally(() => this.enviandoPassword.set(false));
    if (!resultado.ok) {
      this.errorPassword.set(resultado.mensaje);
      return;
    }
    this.errorPassword.set(null);
    this.notificaciones.exito(resultado.mensaje);
    this.formPassword.reset();
    this.enviadoPassword.set(false);
  }
}
