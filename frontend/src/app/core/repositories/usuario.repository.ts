import { Injectable } from '@angular/core';
import { ColeccionHal, listaHal } from '../api/api';
import { DatosRegistro, Rol, Usuario, colorAvatarPara } from '../models/usuario.model';
import { RepositorioHttp } from './repositorio-http';

/** Usuario como lo devuelve ms-usuarios. */
export interface UsuarioDto {
  id: number;
  nombreUsuario: string;
  correo: string;
  nombreCompleto: string;
  rol: Rol;
  activo: boolean;
  fechaRegistro: string;
}

interface RolDto {
  id: number;
  nombre: Rol;
}

/** Campos que acepta PUT /api/usuarios/{id}. Los que van en undefined no se cambian. */
export interface CambiosUsuario {
  correo?: string;
  nombreCompleto?: string;
  password?: string;
  rolId?: number;
  activo?: boolean;
}

export function aUsuario(dto: UsuarioDto): Usuario {
  return { ...dto, colorAvatar: colorAvatarPara(dto.nombreUsuario) };
}

/**
 * Patrón Repository: cuentas de ms-usuarios (/api/usuarios y /api/roles).
 * La lista completa solo la pueden pedir ADMIN y MODERADOR; el resto de las
 * personas solo trabaja con su propia cuenta.
 */
@Injectable({ providedIn: 'root' })
export class UsuarioRepository extends RepositorioHttp<Usuario> {
  private idsDeRol: Promise<Map<Rol, number>> | null = null;

  async cargar(): Promise<Usuario[]> {
    const respuesta = await this.get<ColeccionHal<UsuarioDto>>('/api/usuarios');
    return this.reemplazarTodos(listaHal(respuesta, 'usuarios').map(aUsuario));
  }

  buscarPorNombreUsuario(nombreUsuario: string): Usuario | undefined {
    const buscado = nombreUsuario.trim().toLowerCase();
    return this.todos().find((u) => u.nombreUsuario.toLowerCase() === buscado);
  }

  async miCuenta(): Promise<Usuario> {
    return aUsuario(await this.get<UsuarioDto>('/api/usuarios/me'));
  }

  /** Registro público: ms-usuarios le asigna el rol USUARIO. */
  async registrar(datos: DatosRegistro): Promise<Usuario> {
    return aUsuario(await this.post<UsuarioDto>('/api/usuarios', datos));
  }

  async actualizar(id: number, cambios: CambiosUsuario): Promise<Usuario> {
    const usuario = aUsuario(await this.put<UsuarioDto>(`/api/usuarios/${id}`, cambios));
    if (this.buscarPorId(id)) {
      this.guardarEnCache(usuario);
    }
    return usuario;
  }

  async eliminar(id: number): Promise<void> {
    await this.delete(`/api/usuarios/${id}`);
    this.quitarDeCache(id);
  }

  /** Id numérico de un rol (PUT /api/usuarios pide rolId). La lista de roles se pide una sola vez. */
  async idDeRol(rol: Rol): Promise<number> {
    // Se guarda la promesa, no el resultado: dos llamadas seguidas comparten la misma petición.
    this.idsDeRol ??= this.get<ColeccionHal<RolDto>>('/api/roles').then(
      (respuesta) => new Map(listaHal(respuesta, 'roles').map((r) => [r.nombre, r.id])),
      (error: unknown) => {
        this.idsDeRol = null;
        throw error;
      },
    );
    const id = (await this.idsDeRol).get(rol);
    if (id === undefined) {
      throw new Error(`El rol ${rol} no existe en el servidor`);
    }
    return id;
  }
}
