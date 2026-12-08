/** Roles del foro, iguales a los de la tabla ROLES de ms-usuarios. */
export type Rol = 'ADMIN' | 'MODERADOR' | 'USUARIO';

export const ROLES: readonly Rol[] = ['ADMIN', 'MODERADOR', 'USUARIO'];

export const ETIQUETA_ROL: Record<Rol, string> = {
  ADMIN: 'Administrador',
  MODERADOR: 'Moderador',
  USUARIO: 'Usuario',
};

/** Cuenta tal como la devuelve ms-usuarios (sin la contraseña, que allá se guarda como hash BCrypt). */
export interface Usuario {
  id: number;
  nombreUsuario: string;
  correo: string;
  nombreCompleto: string;
  rol: Rol;
  activo: boolean;
  fechaRegistro: string;
  /** Color del avatar con iniciales. No se guarda: sale del nombre de usuario. */
  colorAvatar: string;
}

/** Datos que pide el formulario de registro. */
export interface DatosRegistro {
  nombreCompleto: string;
  nombreUsuario: string;
  correo: string;
  password: string;
}

/** Datos que se pueden cambiar desde "Modificar perfil". */
export interface DatosPerfil {
  nombreCompleto: string;
  correo: string;
}

/** Colores disponibles para el avatar con iniciales. */
export const COLORES_AVATAR: readonly { valor: string; nombre: string }[] = [
  { valor: '#b4472a', nombre: 'Terracota' },
  { valor: '#4f6b3c', nombre: 'Olivo' },
  { valor: '#265077', nombre: 'Egeo' },
  { valor: '#8a5a12', nombre: 'Ocre' },
  { valor: '#6b3f73', nombre: 'Uva' },
  { valor: '#2f5f5a', nombre: 'Ciprés' },
  { valor: '#434a54', nombre: 'Pizarra' },
];

/** Mismo nombre de usuario, mismo color: así el avatar de una persona se ve igual en todas las pantallas. */
export function colorAvatarPara(nombreUsuario: string): string {
  let hash = 0;
  for (const letra of nombreUsuario.toLowerCase()) {
    hash = (hash * 31 + letra.charCodeAt(0)) % 1_000_003;
  }
  return COLORES_AVATAR[hash % COLORES_AVATAR.length].valor;
}
