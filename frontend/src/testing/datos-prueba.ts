import { Comentario, Tema } from '../app/core/models/foro.model';
import { Norma, Sancion } from '../app/core/models/moderacion.model';
import { UsuarioDto } from '../app/core/repositories/usuario.repository';

/**
 * Datos de prueba con la misma forma que las respuestas de los microservicios
 * (los mismos registros iniciales de los scripts de bd/). Cada función devuelve
 * copias nuevas para que una prueba no afecte a otra.
 */

export const USUARIOS_DTO = (): UsuarioDto[] => [
  usuarioDto(1, 'admin', 'Administrador Ágora', 'ADMIN'),
  usuarioDto(2, 'moderador', 'Ignacio Paredes', 'MODERADOR'),
  usuarioDto(3, 'camila.diaz', 'Camila Díaz', 'USUARIO'),
  usuarioDto(4, 'matias.soto', 'Matías Soto', 'USUARIO'),
  { ...usuarioDto(5, 'fernanda.lagos', 'Fernanda Lagos', 'USUARIO'), activo: false },
];

export function usuarioDto(id: number, nombreUsuario: string, nombreCompleto: string, rol: UsuarioDto['rol']): UsuarioDto {
  return {
    id,
    nombreUsuario,
    correo: `${nombreUsuario}@agoraforos.cl`,
    nombreCompleto,
    rol,
    activo: true,
    fechaRegistro: '2026-11-01T10:00:00',
  };
}

export const ROLES_DTO = () => [
  { id: 1, nombre: 'ADMIN', descripcion: 'Administra' },
  { id: 2, nombre: 'MODERADOR', descripcion: 'Modera' },
  { id: 3, nombre: 'USUARIO', descripcion: 'Participa' },
];

export const CATEGORIAS_DTO = () => [
  { id: 1, nombre: 'Tecnología y Programación', descripcion: 'Lenguajes y herramientas', cantidadTemas: 2, fechaCreacion: '2026-11-01T09:00:00' },
  { id: 2, nombre: 'Videojuegos', descripcion: 'Consolas y PC', cantidadTemas: 2, fechaCreacion: '2026-11-01T09:00:00' },
  { id: 3, nombre: 'Cine y Series', descripcion: null, cantidadTemas: 1, fechaCreacion: '2026-11-01T09:00:00' },
  { id: 4, nombre: 'Deportes', descripcion: 'Fútbol y más', cantidadTemas: 0, fechaCreacion: '2026-11-01T09:00:00' },
  { id: 5, nombre: 'Música', descripcion: 'Bandas y conciertos', cantidadTemas: 0, fechaCreacion: '2026-11-01T09:00:00' },
];

export function temaDto(id: number, cambios: Partial<Tema> = {}): Tema {
  return {
    id,
    categoriaId: 1,
    categoria: 'Tecnología y Programación',
    usuarioId: 3,
    autor: 'camila.diaz',
    titulo: `Tema de prueba ${id}`,
    contenido: `Contenido del tema de prueba número ${id}, con más de veinte caracteres.`,
    estado: 'ABIERTO',
    vistas: id * 10,
    cantidadComentarios: 1,
    fechaCreacion: `2026-11-0${id}T12:00:00`,
    fechaActualizacion: null,
    ...cambios,
  };
}

export const TEMAS_DTO = (): Tema[] => [
  temaDto(1),
  temaDto(2, { categoriaId: 2, categoria: 'Videojuegos', usuarioId: 4, autor: 'matias.soto', vistas: 50 }),
  temaDto(3, { estado: 'CERRADO', cantidadComentarios: 0 }),
  temaDto(4, { categoriaId: 2, categoria: 'Videojuegos', usuarioId: 4, autor: 'matias.soto', cantidadComentarios: 2 }),
  temaDto(5, { categoriaId: 3, categoria: 'Cine y Series', usuarioId: 2, autor: 'moderador' }),
];

/** Tema baneado: ms-foro solo lo devuelve a MODERADOR y ADMIN. */
export const TEMA_BANEADO_DTO = (): Tema =>
  temaDto(7, { usuarioId: 4, autor: 'matias.soto', estado: 'BANEADO', titulo: 'Vendo cuentas', cantidadComentarios: 0 });

export function comentarioDto(id: number, temaId: number, cambios: Partial<Comentario> = {}): Comentario {
  return {
    id,
    temaId,
    usuarioId: 4,
    autor: 'matias.soto',
    contenido: `Comentario ${id} del tema ${temaId}`,
    baneado: false,
    fechaCreacion: `2026-11-0${temaId}T13:0${id % 10}:00`,
    fechaActualizacion: null,
    ...cambios,
  };
}

export const NORMAS_DTO = (): Norma[] => [
  { id: 1, codigo: 'N1', titulo: 'Respeto', descripcion: 'Sin insultos ni ataques personales.', gravedad: 'ALTA', activa: true },
  { id: 2, codigo: 'N2', titulo: 'Sin spam', descripcion: 'Nada de publicidad repetida.', gravedad: 'MEDIA', activa: true },
  { id: 3, codigo: 'N3', titulo: 'Tema correcto', descripcion: 'Publica en la categoría que corresponde.', gravedad: 'BAJA', activa: false },
];

/** Reporte como lo devuelve ms-moderacion (usuarioId, reportadoPor, observacion). */
export function reporteDto(id: number, cambios: Record<string, unknown> = {}) {
  return {
    id,
    tipoContenido: 'TEMA',
    contenidoId: 2,
    normaId: 2,
    norma: 'N2 Sin spam',
    motivo: 'Publicidad repetida en varios temas',
    usuarioId: 3,
    reportadoPor: 'camila.diaz',
    estado: 'PENDIENTE',
    resueltoPor: null,
    observacion: null,
    fechaCreacion: `2026-11-1${id}T10:00:00`,
    fechaResolucion: null,
    ...cambios,
  };
}

export function sancionDto(id: number, cambios: Partial<Sancion> = {}): Sancion {
  return {
    id,
    tipoContenido: 'TEMA',
    contenidoId: 7,
    accion: 'BANEAR',
    normaId: 2,
    norma: 'N2 Sin spam',
    motivo: 'Venta de cuentas, prohibida por las normas',
    moderadorId: 2,
    moderador: 'moderador',
    reporteId: null,
    fecha: `2026-11-2${id}T10:00:00`,
    ...cambios,
  };
}

/** Respuesta de POST /api/auth/login. */
export function loginDto(usuario: UsuarioDto) {
  return { token: `token-de-${usuario.nombreUsuario}`, tipo: 'Bearer', expiraEn: '2099-01-01T00:00:00Z', usuario };
}
