import { Injectable } from '@angular/core';
import { RepositorioHttp } from './repositorio-http';
import { UsuarioDto } from './usuario.repository';

export interface LoginDto {
  token: string;
  tipo: string;
  expiraEn: string;
  usuario: UsuarioDto;
}

export interface RecuperacionDto {
  mensaje: string;
  /** Solo viene si el backend corre en modo demo (sin servidor de correo). */
  codigo?: string;
  expiraEn?: string;
}

interface MensajeDto {
  mensaje: string;
}

/**
 * Patrón Repository: endpoints públicos de /api/auth en ms-usuarios (login y
 * recuperación de contraseña). No guarda nada en caché; por eso no usa la
 * lista de la clase base.
 */
@Injectable({ providedIn: 'root' })
export class AuthRepository extends RepositorioHttp<never> {
  login(usuario: string, password: string): Promise<LoginDto> {
    return this.post<LoginDto>('/api/auth/login', { usuario, password });
  }

  solicitarRecuperacion(correo: string): Promise<RecuperacionDto> {
    return this.post<RecuperacionDto>('/api/auth/recuperacion', { correo });
  }

  verificarCodigo(correo: string, codigo: string): Promise<MensajeDto> {
    return this.post<MensajeDto>('/api/auth/recuperacion/verificar', { correo, codigo });
  }

  restablecerPassword(correo: string, codigo: string, password: string): Promise<MensajeDto> {
    return this.post<MensajeDto>('/api/auth/recuperacion/restablecer', { correo, codigo, password });
  }
}
