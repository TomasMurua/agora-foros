import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { colorAvatarPara } from '../models/usuario.model';
import { ROLES_DTO, USUARIOS_DTO, usuarioDto } from '../../../testing/datos-prueba';
import { esperar, fallar, hal, peticionPendiente, responder } from '../../../testing/http-prueba';
import { UsuarioRepository, aUsuario } from './usuario.repository';

describe('UsuarioRepository', () => {
  let repo: UsuarioRepository;
  let http: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    repo = TestBed.inject(UsuarioRepository);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  /** Deja la caché con los cinco usuarios de prueba. */
  const cargarUsuarios = () => responder(repo.cargar(), 'GET', '/api/usuarios', hal('usuarios', USUARIOS_DTO()));

  it('aUsuario agrega el color del avatar según el nombre de usuario', () => {
    const dto = usuarioDto(3, 'camila.diaz', 'Camila Díaz', 'USUARIO');
    expect(aUsuario(dto)).toEqual({ ...dto, colorAvatar: colorAvatarPara('camila.diaz') });
  });

  describe('cargar', () => {
    it('pide GET /api/usuarios, convierte cada cuenta y marca la caché como cargada', async () => {
      const usuarios = await cargarUsuarios();

      expect(usuarios.length).toBe(5);
      expect(usuarios[0].colorAvatar).toBe(colorAvatarPara('admin'));
      expect(repo.todos()).toEqual(usuarios);
      expect(repo.cargado()).toBeTrue();
    });

    it('entiende la colección vacía (HAL sin _embedded)', async () => {
      expect(await responder(repo.cargar(), 'GET', '/api/usuarios', hal('usuarios', []))).toEqual([]);
      expect(repo.cargado()).toBeTrue();
    });

    it('si falla, rechaza la promesa y no toca la caché', async () => {
      const promesa = repo.cargar();
      fallar(await peticionPendiente('GET', '/api/usuarios'), 403, 'Acceso denegado');

      await expectAsync(promesa).toBeRejectedWith(jasmine.any(HttpErrorResponse));
      expect(repo.todos()).toEqual([]);
      expect(repo.cargado()).toBeFalse();
    });
  });

  it('buscarPorNombreUsuario ignora mayúsculas y espacios', async () => {
    await cargarUsuarios();
    expect(repo.buscarPorNombreUsuario('  Matias.Soto ')?.id).toBe(4);
    expect(repo.buscarPorNombreUsuario('nadie')).toBeUndefined();
  });

  it('miCuenta pide GET /api/usuarios/me y no guarda nada en la caché', async () => {
    const dto = USUARIOS_DTO()[2];
    const cuenta = await responder(repo.miCuenta(), 'GET', '/api/usuarios/me', dto);

    expect(cuenta).toEqual(aUsuario(dto));
    expect(repo.todos()).toEqual([]);
  });

  describe('registrar', () => {
    const datos = {
      nombreCompleto: 'Nueva Persona',
      nombreUsuario: 'nueva.persona',
      correo: 'nueva@agoraforos.cl',
      password: 'Agora2026!',
    };

    it('envía POST /api/usuarios con los datos del formulario', async () => {
      const promesa = repo.registrar(datos);
      const req = await peticionPendiente('POST', '/api/usuarios');
      expect(req.request.body).toEqual(datos);
      req.flush(usuarioDto(6, 'nueva.persona', 'Nueva Persona', 'USUARIO'), { status: 201, statusText: 'Created' });

      const usuario = await promesa;
      expect(usuario.id).toBe(6);
      expect(usuario.colorAvatar).toBe(colorAvatarPara('nueva.persona'));
      expect(repo.todos()).toEqual([]);
    });

    it('rechaza la promesa si el correo ya existe', async () => {
      const promesa = repo.registrar(datos);
      fallar(await peticionPendiente('POST', '/api/usuarios'), 409, 'El correo ya está registrado');
      await expectAsync(promesa).toBeRejectedWith(jasmine.objectContaining({ status: 409 }));
    });
  });

  describe('actualizar', () => {
    it('envía PUT /api/usuarios/{id} y reemplaza la cuenta en la caché', async () => {
      await cargarUsuarios();
      const promesa = repo.actualizar(3, { nombreCompleto: 'Camila Díaz Rojas' });
      const req = await peticionPendiente('PUT', '/api/usuarios/3');
      expect(req.request.body).toEqual({ nombreCompleto: 'Camila Díaz Rojas' });
      req.flush({ ...USUARIOS_DTO()[2], nombreCompleto: 'Camila Díaz Rojas' });

      const usuario = await promesa;
      expect(usuario.nombreCompleto).toBe('Camila Díaz Rojas');
      expect(repo.buscarPorId(3)?.nombreCompleto).toBe('Camila Díaz Rojas');
      expect(repo.todos().length).toBe(5);
    });

    it('no agrega la cuenta a la caché si no estaba (por ejemplo, la propia sin la lista cargada)', async () => {
      const usuario = await responder(
        repo.actualizar(3, { correo: 'camila@agoraforos.cl' }),
        'PUT',
        '/api/usuarios/3',
        {
          ...USUARIOS_DTO()[2],
          correo: 'camila@agoraforos.cl',
        },
      );

      expect(usuario.correo).toBe('camila@agoraforos.cl');
      expect(repo.todos()).toEqual([]);
    });

    it('si falla, la caché queda igual', async () => {
      await cargarUsuarios();
      const antes = repo.todos();
      const promesa = repo.actualizar(3, { rolId: 1 });
      fallar(await peticionPendiente('PUT', '/api/usuarios/3'), 400, 'Datos inválidos');

      await expectAsync(promesa).toBeRejected();
      expect(repo.todos()).toBe(antes);
    });
  });

  describe('eliminar', () => {
    it('envía DELETE /api/usuarios/{id} y saca la cuenta de la caché', async () => {
      await cargarUsuarios();
      await responder(repo.eliminar(5), 'DELETE', '/api/usuarios/5', null, { status: 204, statusText: 'No Content' });

      expect(repo.buscarPorId(5)).toBeUndefined();
      expect(repo.todos().length).toBe(4);
    });

    it('si falla, la cuenta sigue en la caché', async () => {
      await cargarUsuarios();
      const promesa = repo.eliminar(1);
      fallar(await peticionPendiente('DELETE', '/api/usuarios/1'), 409, 'No se puede eliminar');

      await expectAsync(promesa).toBeRejected();
      expect(repo.buscarPorId(1)).toBeDefined();
    });
  });

  describe('idDeRol', () => {
    it('pide la lista de roles una sola vez y entrega el id de cada uno', async () => {
      expect(await responder(repo.idDeRol('MODERADOR'), 'GET', '/api/roles', hal('roles', ROLES_DTO()))).toBe(2);

      expect(await repo.idDeRol('USUARIO')).toBe(3);
      expect(await repo.idDeRol('ADMIN')).toBe(1);
      await esperar();
      http.expectNone('/api/roles');
    });

    it('dos llamadas seguidas comparten una sola petición de roles', async () => {
      const a = repo.idDeRol('ADMIN');
      const b = repo.idDeRol('USUARIO');
      (await peticionPendiente('GET', '/api/roles')).flush(hal('roles', ROLES_DTO()));
      expect(await a).toBe(1);
      expect(await b).toBe(3);
      http.expectNone('/api/roles');
    });

    it('falla con un mensaje claro si el servidor no tiene el rol', async () => {
      const promesa = repo.idDeRol('USUARIO');
      (await peticionPendiente('GET', '/api/roles')).flush(hal('roles', ROLES_DTO().slice(0, 2)));

      await expectAsync(promesa).toBeRejectedWithError('El rol USUARIO no existe en el servidor');
    });

    it('si la lista de roles no llega, la vuelve a pedir la próxima vez', async () => {
      const primera = repo.idDeRol('ADMIN');
      fallar(await peticionPendiente('GET', '/api/roles'), 500, 'Error interno');
      await expectAsync(primera).toBeRejectedWith(jasmine.any(HttpErrorResponse));

      expect(await responder(repo.idDeRol('ADMIN'), 'GET', '/api/roles', hal('roles', ROLES_DTO()))).toBe(1);
    });
  });
});
