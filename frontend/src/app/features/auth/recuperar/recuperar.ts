import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthFacade, SolicitudRecuperacion } from '../../../core/facades/auth.facade';
import { NotificacionService } from '../../../core/services/notificacion.service';
import {
  LIMITES,
  PATRONES,
  camposIguales,
  codigoVerificacion,
  correoValido,
  passwordSegura,
} from '../../../core/validators/agora.validators';
import { CampoError } from '../../../shared/components/campo-error';
import { ChecklistPassword } from '../../../shared/components/checklist-password';

type Paso = 1 | 2 | 3;

/**
 * Página contenedora: recuperación de contraseña en tres pasos (correo,
 * código de 6 dígitos y nueva contraseña). Cuando ms-usuarios corre en modo
 * demo (sin servidor de correo) devuelve el código y se muestra en un aviso
 * en pantalla.
 */
@Component({
  selector: 'app-recuperar',
  imports: [ReactiveFormsModule, RouterLink, CampoError, ChecklistPassword],
  templateUrl: './recuperar.html',
})
export class Recuperar {
  private readonly auth = inject(AuthFacade);
  private readonly router = inject(Router);
  private readonly notificaciones = inject(NotificacionService);

  protected readonly limites = LIMITES;
  protected readonly patrones = PATRONES;
  protected readonly pasos = [
    { numero: 1, nombre: 'Correo' },
    { numero: 2, nombre: 'Código' },
    { numero: 3, nombre: 'Nueva contraseña' },
  ];
  protected readonly paso = signal<Paso>(1);
  protected readonly enviado = signal(false);
  /** true mientras se espera la respuesta del backend; evita el doble envío. */
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly aviso = signal<SolicitudRecuperacion | null>(null);

  protected readonly formCorreo = new FormGroup({
    correo: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(LIMITES.correo.max), correoValido],
    }),
  });

  protected readonly formCodigo = new FormGroup({
    codigo: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, codigoVerificacion],
    }),
  });

  /**
   * Sin sesión el frontend no conoce el nombre de usuario de la cuenta, así
   * que la regla "no contener el nombre de usuario" la revisa ms-usuarios al
   * guardar y su mensaje aparece como error.
   */
  protected readonly formPassword = new FormGroup(
    {
      password: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, passwordSegura(() => '')],
      }),
      confirmacion: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    },
    { validators: [camposIguales('password', 'confirmacion')] },
  );

  protected invalido(control: FormControl): boolean {
    return control.invalid && (control.touched || this.enviado());
  }

  protected async enviarCorreo(): Promise<void> {
    this.enviado.set(true);
    this.formCorreo.markAllAsTouched();
    if (this.formCorreo.invalid || this.enviando()) {
      return;
    }
    this.enviando.set(true);
    const resultado = await this.auth
      .solicitarRecuperacion(this.formCorreo.controls.correo.value)
      .finally(() => this.enviando.set(false));
    if (!resultado.ok) {
      this.error.set(resultado.mensaje);
      return;
    }
    this.error.set(null);
    this.aviso.set(resultado.dato ?? { mensaje: resultado.mensaje, codigo: null });
    this.avanzar(2);
  }

  protected async verificar(): Promise<void> {
    this.enviado.set(true);
    this.formCodigo.markAllAsTouched();
    if (this.formCodigo.invalid || this.enviando()) {
      return;
    }
    this.enviando.set(true);
    const resultado = await this.auth
      .verificarCodigo(this.formCodigo.controls.codigo.value)
      .finally(() => this.enviando.set(false));
    if (!resultado.ok) {
      this.error.set(resultado.mensaje);
      if (resultado.mensaje.includes('Solicita')) {
        this.aviso.set(null);
        this.formCodigo.reset();
        this.avanzar(1);
        this.error.set(resultado.mensaje);
      }
      return;
    }
    this.error.set(null);
    this.notificaciones.exito(resultado.mensaje);
    this.avanzar(3);
  }

  protected async guardar(): Promise<void> {
    this.enviado.set(true);
    this.formPassword.markAllAsTouched();
    if (this.formPassword.invalid || this.enviando()) {
      return;
    }
    this.enviando.set(true);
    const resultado = await this.auth
      .restablecerPassword(this.formPassword.controls.password.value)
      .finally(() => this.enviando.set(false));
    if (!resultado.ok) {
      if (resultado.mensaje.includes('Solicita')) {
        // El código venció o se anuló mientras se elegía la clave: hay que pedir uno nuevo.
        this.aviso.set(null);
        this.formCodigo.reset();
        this.formPassword.reset();
        this.avanzar(1);
      }
      this.error.set(resultado.mensaje);
      return;
    }
    this.notificaciones.exito(resultado.mensaje);
    void this.router.navigate(['/iniciar-sesion']);
  }

  protected async reenviar(): Promise<void> {
    this.formCodigo.reset();
    await this.enviarCorreo();
  }

  private avanzar(paso: Paso): void {
    this.paso.set(paso);
    this.enviado.set(false);
  }
}
