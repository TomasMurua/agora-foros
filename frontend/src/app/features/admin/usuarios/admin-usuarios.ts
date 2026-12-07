import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { startWith } from 'rxjs';
import { AdminFacade, UsuarioAdmin } from '../../../core/facades/admin.facade';
import { Resultado } from '../../../core/models/resultado.model';
import { ETIQUETA_ROL, ROLES, Rol } from '../../../core/models/usuario.model';
import { ConfirmacionService } from '../../../core/services/confirmacion.service';
import { NotificacionService } from '../../../core/services/notificacion.service';
import { normalizar } from '../../../core/utils/texto';
import { Avatar } from '../../../shared/components/avatar';
import { CampoError } from '../../../shared/components/campo-error';
import { EstadoVacio } from '../../../shared/components/estado-vacio';

/** Página contenedora: lista de cuentas con filtros, cambio de rol, bloqueo y eliminación. */
@Component({
  selector: 'app-admin-usuarios',
  imports: [ReactiveFormsModule, DatePipe, Avatar, EstadoVacio, CampoError],
  templateUrl: './admin-usuarios.html',
})
export class AdminUsuarios implements OnInit {
  protected readonly admin = inject(AdminFacade);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly notificaciones = inject(NotificacionService);

  protected readonly roles = ROLES;
  protected readonly etiquetaRol = ETIQUETA_ROL;

  /** true mientras se pide la lista de cuentas. */
  protected readonly cargando = signal(true);
  /** Mensaje del último intento de carga fallido, o null. */
  protected readonly errorCarga = signal<string | null>(null);
  /** true mientras corre un cambio sobre una cuenta; evita enviar dos veces la misma acción. */
  protected readonly procesando = signal(false);

  protected readonly filtros = new FormGroup({
    texto: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(60)] }),
    rol: new FormControl<Rol | ''>('', { nonNullable: true }),
    estado: new FormControl<'' | 'activos' | 'bloqueados'>('', { nonNullable: true }),
  });

  private readonly valores = toSignal(
    this.filtros.valueChanges.pipe(startWith(this.filtros.getRawValue())),
    { requireSync: true },
  );

  protected readonly lista = computed(() => {
    const { texto, rol, estado } = { ...this.filtros.getRawValue(), ...this.valores() };
    const buscado = normalizar(texto ?? '');
    return this.admin.usuarios().filter((u) => {
      if (rol && u.rol !== rol) return false;
      if (estado === 'activos' && !u.activo) return false;
      if (estado === 'bloqueados' && u.activo) return false;
      if (buscado) {
        return normalizar(`${u.nombreUsuario} ${u.nombreCompleto} ${u.correo}`).includes(buscado);
      }
      return true;
    });
  });

  ngOnInit(): void {
    void this.cargar();
  }

  /** Pide las cuentas a ms-usuarios. También lo usa el botón "Reintentar". */
  protected async cargar(): Promise<void> {
    this.cargando.set(true);
    this.errorCarga.set(null);
    const resultado = await this.admin.cargarUsuarios();
    this.cargando.set(false);
    if (!resultado.ok) {
      this.errorCarga.set(resultado.mensaje);
      this.notificaciones.error(resultado.mensaje);
    }
  }

  protected async cambiarRol(u: UsuarioAdmin, evento: Event): Promise<void> {
    const select = evento.target as HTMLSelectElement;
    const rol = select.value as Rol;
    const ok = await this.confirmacion.confirmar({
      titulo: 'Cambiar rol',
      mensaje: `${u.nombreUsuario} pasará de ${ETIQUETA_ROL[u.rol]} a ${ETIQUETA_ROL[rol]}. Sus permisos cambian de inmediato.`,
      textoConfirmar: 'Cambiar rol',
    });
    const cambiado = ok && (await this.ejecutar(() => this.admin.cambiarRol(u.id, rol)));
    if (!cambiado) {
      // El select ya muestra el rol nuevo: si no se aplicó, vuelve al que tiene la cuenta.
      select.value = u.rol;
    }
  }

  protected async alternarBloqueo(u: UsuarioAdmin): Promise<void> {
    const ok = await this.confirmacion.confirmar({
      titulo: u.activo ? 'Bloquear cuenta' : 'Desbloquear cuenta',
      mensaje: u.activo
        ? `${u.nombreUsuario} no podrá iniciar sesión mientras su cuenta esté bloqueada. Si tiene una sesión abierta, se cerrará.`
        : `${u.nombreUsuario} podrá volver a iniciar sesión.`,
      textoConfirmar: u.activo ? 'Bloquear' : 'Desbloquear',
      peligro: u.activo,
    });
    if (ok) {
      await this.ejecutar(() => this.admin.alternarBloqueo(u.id));
    }
  }

  protected async eliminar(u: UsuarioAdmin): Promise<void> {
    const ok = await this.confirmacion.confirmar({
      titulo: 'Eliminar cuenta',
      mensaje: `Vas a eliminar la cuenta de ${u.nombreUsuario}. ${u.temas === 0 ? 'No tiene temas publicados.' : u.temas === 1 ? 'Su tema quedará publicado.' : `Sus ${u.temas} temas quedarán publicados.`} Esta acción no se puede deshacer.`,
      textoConfirmar: 'Eliminar cuenta',
      peligro: true,
    });
    if (ok) {
      await this.ejecutar(() => this.admin.eliminarUsuario(u.id));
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
