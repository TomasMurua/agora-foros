import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SIN_CONEXION } from '../api/api';
import { SesionStore } from '../api/sesion.store';
import { DatosRegistro } from '../models/usuario.model';
import { TemaRepository } from '../repositories/foro.repository';
import { UsuarioRepository } from '../repositories/usuario.repository';
import { TEMAS_DTO, USUARIOS_DTO, comentarioDto, loginDto, usuarioDto } from '../../../testing/datos-prueba';
import { esperar, fallar, hal, iniciarSesionComo, responder } from '../../../testing/http-prueba';
import { AuthFacade } from './auth.facade';

describe('AuthFacade', () => {
  let auth: AuthFacade;
  let http: HttpTestingController;

  /** Espera a que la fachada haga la siguiente petición y la devuelve sin responderla. */
  async function siguiente(metodo: string, url: string): Promise<TestRequest> {
    await esperar();
    return http.expectOne((r) => r.method === metodo && r.urlWithParams === url, `${metodo} ${url}`);
  }

  const CORREO = 'camila.diaz@agoraforos.cl';
  const CLAVE_VALIDA = 'Segura#2026';

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthFacade);
  });

  afterEach(() => http.verify());

  describe('estado de la sesión', () => {
    it('sin sesión no hay usuario, rol ni permisos', () => {
      expect(auth.usuarioActual()).toBeNull();
      expect(auth.estaAutenticado()).toBeFalse();
      expect(auth.rol()).toBeNull();
      expect(auth.esAdmin()).toBeFalse();
      expect(auth.esModerador()).toBeFalse();
      expect(auth.tieneRol('ADMIN', 'MODERADOR', 'USUARIO')).toBeFalse();
    });

    it('un ADMIN también cuenta como moderador', () => {
      iniciarSesionComo('ADMIN');
      expect(auth.estaAutenticado()).toBeTrue();
      expect(auth.rol()).toBe('ADMIN');
      expect(auth.esAdmin()).toBeTrue();
      expect(auth.esModerador()).toBeTrue();
      expect(auth.tieneRol('ADMIN')).toBeTrue();
      expect(auth.tieneRol('USUARIO')).toBeFalse();
    });

    it('un MODERADOR modera pero no administra', () => {
      iniciarSesionComo('MODERADOR');
      expect(auth.esModerador()).toBeTrue();
      expect(auth.esAdmin()).toBeFalse();
      expect(auth.tieneRol('MODERADOR', 'ADMIN')).toBeTrue();
    });

    it('un USUARIO no modera ni administra', () => {
      iniciarSesionComo('USUARIO');
      expect(auth.usuarioActual()?.nombreUsuario).toBe('camila.diaz');
      expect(auth.esModerador()).toBeFalse();
      expect(auth.esAdmin()).toBeFalse();
      expect(auth.tieneRol('USUARIO')).toBeTrue();
    });

    it('se actualiza sola cuando la sesión se cierra', () => {
      iniciarSesionComo('MODERADOR');
      expect(auth.esModerador()).toBeTrue();
      TestBed.inject(SesionStore).cerrar();
      expect(auth.esModerador()).toBeFalse();
      expect(auth.usuarioActual()).toBeNull();
    });
  });

  describe('usuarioPorNombre', () => {
    it('devuelve la cuenta propia sin buscar en la lista', () => {
      iniciarSesionComo('camila');
      expect(auth.usuarioPorNombre('camila.diaz')).toBe(auth.usuarioActual()!);
    });

    it('busca las demás cuentas en la lista cargada, sin importar mayúsculas', async () => {
      iniciarSesionComo('ADMIN');
      await responder(TestBed.inject(UsuarioRepository).cargar(), 'GET', '/api/usuarios', hal('usuarios', USUARIOS_DTO()));
      expect(auth.usuarioPorNombre(' Matias.Soto ')?.id).toBe(4);
      expect(auth.usuarioPorNombre('nadie')).toBeUndefined();
    });

    it('sin sesión ni lista cargada no encuentra a nadie', () => {
      expect(auth.usuarioPorNombre('camila.diaz')).toBeUndefined();
    });
  });

  describe('iniciarSesion', () => {
    it('envía las credenciales, abre la sesión y saluda por el primer nombre', async () => {
      const promesa = auth.iniciarSesion('  camila.diaz  ', 'Clave#123');
      const req = await siguiente('POST', '/api/auth/login');
      expect(req.request.body).toEqual({ usuario: 'camila.diaz', password: 'Clave#123' });
      req.flush(loginDto(usuarioDto(3, 'camila.diaz', 'Camila Díaz', 'USUARIO')));
      const r = await promesa;

      expect(r.ok).toBeTrue();
      expect(r.mensaje).toBe('Hola de nuevo, Camila.');
      expect(r.dato?.colorAvatar).toMatch(/^#[0-9a-f]{6}$/);
      expect(auth.usuarioActual()?.id).toBe(3);
      expect(TestBed.inject(SesionStore).token()).toBe('token-de-camila.diaz');
      expect(sessionStorage.getItem('agora.sesion')).toContain('camila.diaz');
    });

    it('devuelve el mensaje del backend si las credenciales no sirven', async () => {
      const promesa = auth.iniciarSesion('camila.diaz', 'mala');
      fallar(await siguiente('POST', '/api/auth/login'), 401, 'Usuario o contraseña incorrectos');
      const r = await promesa;

      expect(r).toEqual({ ok: false, mensaje: 'Usuario o contraseña incorrectos.' });
      expect(auth.estaAutenticado()).toBeFalse();
    });

    it('avisa cuando no hay conexión con el servidor', async () => {
      const promesa = auth.iniciarSesion('camila.diaz', 'Clave#123');
      (await siguiente('POST', '/api/auth/login')).error(new ProgressEvent('error'));
      expect((await promesa).mensaje).toBe(SIN_CONEXION);
    });
  });

  describe('cerrarSesion', () => {
    it('cierra la sesión y olvida la lista de cuentas', async () => {
      iniciarSesionComo('ADMIN');
      const usuarios = TestBed.inject(UsuarioRepository);
      await responder(usuarios.cargar(), 'GET', '/api/usuarios', hal('usuarios', USUARIOS_DTO()));
      expect(usuarios.cargado()).toBeTrue();

      auth.cerrarSesion();

      expect(auth.usuarioActual()).toBeNull();
      expect(usuarios.todos()).toEqual([]);
      expect(usuarios.cargado()).toBeFalse();
      expect(sessionStorage.getItem('agora.sesion')).toBeNull();
    });
  });

  describe('registrar', () => {
    const datos = (cambios: Partial<DatosRegistro> = {}): DatosRegistro => ({
      nombreCompleto: '  Valentina Rojas ',
      nombreUsuario: ' Vale.Rojas ',
      correo: ' Vale.Rojas@Correo.CL ',
      password: CLAVE_VALIDA,
      ...cambios,
    });

    it('crea la cuenta con los datos limpios y deja la sesión iniciada', async () => {
      const promesa = auth.registrar(datos());

      const alta = await siguiente('POST', '/api/usuarios');
      expect(alta.request.body).toEqual({
        nombreCompleto: 'Valentina Rojas',
        nombreUsuario: 'vale.rojas',
        correo: 'vale.rojas@correo.cl',
        password: CLAVE_VALIDA,
      });
      alta.flush(usuarioDto(6, 'vale.rojas', 'Valentina Rojas', 'USUARIO'));

      const login = await siguiente('POST', '/api/auth/login');
      expect(login.request.body).toEqual({ usuario: 'vale.rojas', password: CLAVE_VALIDA });
      login.flush(loginDto(usuarioDto(6, 'vale.rojas', 'Valentina Rojas', 'USUARIO')));

      const r = await promesa;
      expect(r.ok).toBeTrue();
      expect(r.mensaje).toBe('Tu cuenta quedó creada. Ya puedes publicar y comentar.');
      expect(r.dato?.nombreUsuario).toBe('vale.rojas');
      expect(auth.usuarioActual()?.id).toBe(6);
    });

    it('rechaza una contraseña corta sin llamar al backend', async () => {
      const r = await auth.registrar(datos({ password: 'Ab#1' }));
      expect(r).toEqual({ ok: false, mensaje: 'La contraseña no cumple: entre 8 y 20 caracteres.' });
      http.expectNone('/api/usuarios');
    });

    it('rechaza una contraseña que contiene el nombre de usuario, aunque cambien las mayúsculas', async () => {
      const r = await auth.registrar(datos({ password: 'VALE.ROJAS#1a' }));
      expect(r.ok).toBeFalse();
      expect(r.mensaje).toBe('La contraseña no cumple: no debe contener tu nombre de usuario.');
    });

    it('si el backend rechaza el alta no intenta iniciar sesión', async () => {
      const promesa = auth.registrar(datos());
      fallar(await siguiente('POST', '/api/usuarios'), 409, 'El correo ya está registrado');
      const r = await promesa;

      expect(r).toEqual({ ok: false, mensaje: 'El correo ya está registrado.' });
      http.expectNone('/api/auth/login');
      expect(auth.estaAutenticado()).toBeFalse();
    });

    it('si la cuenta se crea pero el login falla, avisa que la cuenta existe', async () => {
      const promesa = auth.registrar(datos());
      (await siguiente('POST', '/api/usuarios')).flush(usuarioDto(6, 'vale.rojas', 'Valentina Rojas', 'USUARIO'));
      fallar(await siguiente('POST', '/api/auth/login'), 403, 'La cuenta está bloqueada');
      const r = await promesa;

      expect(r).toEqual({
        ok: false,
        mensaje: 'Tu cuenta quedó creada, pero no pudimos iniciar sesión: La cuenta está bloqueada. Inicia sesión con tus datos.',
      });
      expect(auth.estaAutenticado()).toBeFalse();
    });
  });

  describe('recuperación de contraseña', () => {
    /** Paso 1 completo, con la respuesta indicada. */
    async function solicitar(respuesta: object = { mensaje: 'Te enviamos un código', codigo: '482913' }) {
      const promesa = auth.solicitarRecuperacion(`  ${CORREO.toUpperCase()} `);
      (await siguiente('POST', '/api/auth/recuperacion')).flush(respuesta);
      return promesa;
    }

    /** Paso 2 completo, con el código aceptado. */
    async function verificar(codigo = '482913') {
      const promesa = auth.verificarCodigo(codigo);
      (await siguiente('POST', '/api/auth/recuperacion/verificar')).flush({ mensaje: 'Código correcto' });
      return promesa;
    }

    describe('paso 1: solicitarRecuperacion', () => {
      it('envía el correo en minúsculas y muestra el código en modo demo', async () => {
        const promesa = auth.solicitarRecuperacion(' Camila.Diaz@AgoraForos.cl ');
        const req = await siguiente('POST', '/api/auth/recuperacion');
        expect(req.request.body).toEqual({ correo: CORREO });
        req.flush({ mensaje: 'Te enviamos un código', codigo: '482913', expiraEn: '2026-12-07T10:15:00' });
        const r = await promesa;

        expect(r.ok).toBeTrue();
        expect(r.mensaje).toBe('Te enviamos un código.');
        expect(r.dato).toEqual({ mensaje: 'Te enviamos un código.', codigo: '482913' });
      });

      it('deja el código en null cuando el backend no lo devuelve', async () => {
        const r = await solicitar({ mensaje: 'Revisa tu correo.' });
        expect(r.mensaje).toBe('Revisa tu correo.');
        expect(r.dato?.codigo).toBeNull();
      });

      it('devuelve el error del backend', async () => {
        const promesa = auth.solicitarRecuperacion(CORREO);
        fallar(await siguiente('POST', '/api/auth/recuperacion'), 404, 'No hay una cuenta con ese correo');
        expect(await promesa).toEqual({ ok: false, mensaje: 'No hay una cuenta con ese correo.' });
      });
    });

    describe('paso 2: verificarCodigo', () => {
      it('pide solicitar un código primero', async () => {
        expect(await auth.verificarCodigo('482913')).toEqual({ ok: false, mensaje: 'Primero solicita un código.' });
      });

      it('envía el correo del paso 1 y el código sin espacios', async () => {
        await solicitar();
        const promesa = auth.verificarCodigo(' 482913 ');
        const req = await siguiente('POST', '/api/auth/recuperacion/verificar');
        expect(req.request.body).toEqual({ correo: CORREO, codigo: '482913' });
        req.flush({ mensaje: 'Código correcto' });

        expect(await promesa).toEqual({ ok: true, mensaje: 'Código correcto.', dato: undefined });
      });

      it('devuelve el error si el código no sirve', async () => {
        await solicitar();
        const promesa = auth.verificarCodigo('000000');
        fallar(await siguiente('POST', '/api/auth/recuperacion/verificar'), 400, 'El código no es válido');
        expect(await promesa).toEqual({ ok: false, mensaje: 'El código no es válido.' });
      });
    });

    describe('paso 3: restablecerPassword', () => {
      it('pide verificar el código si no se ha hecho ningún paso', async () => {
        expect(await auth.restablecerPassword(CLAVE_VALIDA)).toEqual({
          ok: false,
          mensaje: 'Primero verifica el código que te enviamos.',
        });
      });

      it('pide verificar el código si solo se hizo el paso 1', async () => {
        await solicitar();
        const r = await auth.restablecerPassword(CLAVE_VALIDA);
        expect(r.mensaje).toBe('Primero verifica el código que te enviamos.');
      });

      it('no deja usar un código que el backend rechazó', async () => {
        await solicitar();
        const promesa = auth.verificarCodigo('000000');
        fallar(await siguiente('POST', '/api/auth/recuperacion/verificar'), 400, 'El código no es válido');
        await promesa;

        expect((await auth.restablecerPassword(CLAVE_VALIDA)).ok).toBeFalse();
      });

      it('pedir un código nuevo anula el que ya estaba verificado', async () => {
        await solicitar();
        await verificar();
        await solicitar();

        expect((await auth.restablecerPassword(CLAVE_VALIDA)).mensaje).toBe('Primero verifica el código que te enviamos.');
      });

      it('guarda la nueva contraseña con el correo y el código verificados, y termina el proceso', async () => {
        await solicitar();
        await verificar(' 482913 ');
        const promesa = auth.restablecerPassword(CLAVE_VALIDA);
        const req = await siguiente('POST', '/api/auth/recuperacion/restablecer');
        expect(req.request.body).toEqual({ correo: CORREO, codigo: '482913', password: CLAVE_VALIDA });
        req.flush({ mensaje: 'Tu contraseña cambió' });

        expect(await promesa).toEqual({ ok: true, mensaje: 'Tu contraseña cambió.', dato: undefined });
        expect((await auth.restablecerPassword(CLAVE_VALIDA)).ok).toBeFalse();
      });

      it('si el backend falla se puede reintentar con el mismo código', async () => {
        await solicitar();
        await verificar();
        const primera = auth.restablecerPassword('corta');
        fallar(await siguiente('POST', '/api/auth/recuperacion/restablecer'), 400, 'La contraseña no es segura');
        expect(await primera).toEqual({ ok: false, mensaje: 'La contraseña no es segura.' });

        const segunda = auth.restablecerPassword(CLAVE_VALIDA);
        (await siguiente('POST', '/api/auth/recuperacion/restablecer')).flush({ mensaje: 'Listo' });
        expect((await segunda).ok).toBeTrue();
      });
    });
  });

  describe('actualizarPerfil', () => {
    it('pide iniciar sesión', async () => {
      const r = await auth.actualizarPerfil({ nombreCompleto: 'X', correo: 'x@x.cl' });
      expect(r).toEqual({ ok: false, mensaje: 'Debes iniciar sesión.' });
    });

    it('guarda los datos limpios y actualiza la sesión sin cambiar el token', async () => {
      iniciarSesionComo('camila');
      const promesa = auth.actualizarPerfil({ nombreCompleto: '  Camila Díaz Rojas ', correo: ' Camila@Nuevo.CL ' });
      const req = await siguiente('PUT', '/api/usuarios/3');
      expect(req.request.body).toEqual({ nombreCompleto: 'Camila Díaz Rojas', correo: 'camila@nuevo.cl' });
      req.flush({ ...usuarioDto(3, 'camila.diaz', 'Camila Díaz Rojas', 'USUARIO'), correo: 'camila@nuevo.cl' });
      const r = await promesa;

      expect(r.ok).toBeTrue();
      expect(r.mensaje).toBe('Tus datos quedaron guardados.');
      expect(r.dato?.correo).toBe('camila@nuevo.cl');
      expect(auth.usuarioActual()?.nombreCompleto).toBe('Camila Díaz Rojas');
      expect(TestBed.inject(SesionStore).token()).toBe('token-camila.diaz');
    });

    it('si el backend rechaza el cambio, la sesión queda igual', async () => {
      iniciarSesionComo('camila');
      const promesa = auth.actualizarPerfil({ nombreCompleto: 'Camila Díaz', correo: 'matias.soto@agoraforos.cl' });
      fallar(await siguiente('PUT', '/api/usuarios/3'), 409, 'El correo ya está registrado');

      expect(await promesa).toEqual({ ok: false, mensaje: 'El correo ya está registrado.' });
      expect(auth.usuarioActual()?.correo).toBe(CORREO);
    });
  });

  describe('cambiarPassword', () => {
    it('pide iniciar sesión', async () => {
      expect((await auth.cambiarPassword('Vieja#2026', CLAVE_VALIDA)).mensaje).toBe('Debes iniciar sesión.');
    });

    it('la nueva contraseña debe ser distinta de la actual', async () => {
      iniciarSesionComo('camila');
      const r = await auth.cambiarPassword(CLAVE_VALIDA, CLAVE_VALIDA);
      expect(r).toEqual({ ok: false, mensaje: 'La nueva contraseña debe ser distinta de la actual.' });
    });

    it('revisa las reglas de la nueva contraseña antes de llamar al backend', async () => {
      iniciarSesionComo('camila');
      const r = await auth.cambiarPassword('Vieja#2026', 'sinmayuscula#1');
      expect(r).toEqual({ ok: false, mensaje: 'La contraseña no cumple: al menos una letra mayúscula.' });
    });

    it('confirma la clave actual con un login y no cambia nada si responde 401', async () => {
      iniciarSesionComo('camila');
      const promesa = auth.cambiarPassword('Equivocada#1', CLAVE_VALIDA);
      const login = await siguiente('POST', '/api/auth/login');
      expect(login.request.body).toEqual({ usuario: 'camila.diaz', password: 'Equivocada#1' });
      fallar(login, 401, 'Usuario o contraseña incorrectos');

      expect(await promesa).toEqual({ ok: false, mensaje: 'La contraseña actual no es correcta.' });
      http.expectNone('/api/usuarios/3');
    });

    it('si el login de confirmación falla por otra causa, muestra esa causa', async () => {
      iniciarSesionComo('camila');
      const promesa = auth.cambiarPassword('Vieja#2026', CLAVE_VALIDA);
      fallar(await siguiente('POST', '/api/auth/login'), 503, 'Servicio no disponible');

      expect(await promesa).toEqual({ ok: false, mensaje: 'Servicio no disponible.' });
      http.expectNone('/api/usuarios/3');
    });

    it('con la clave actual confirmada guarda la nueva', async () => {
      iniciarSesionComo('camila');
      const promesa = auth.cambiarPassword('Vieja#2026', CLAVE_VALIDA);
      (await siguiente('POST', '/api/auth/login')).flush(loginDto(USUARIOS_DTO()[2]));
      const put = await siguiente('PUT', '/api/usuarios/3');
      expect(put.request.body).toEqual({ password: CLAVE_VALIDA });
      put.flush(USUARIOS_DTO()[2]);

      expect(await promesa).toEqual({ ok: true, mensaje: 'Tu contraseña cambió.', dato: undefined });
    });

    it('devuelve el error del backend al guardar', async () => {
      iniciarSesionComo('camila');
      const promesa = auth.cambiarPassword('Vieja#2026', CLAVE_VALIDA);
      (await siguiente('POST', '/api/auth/login')).flush(loginDto(USUARIOS_DTO()[2]));
      fallar(await siguiente('PUT', '/api/usuarios/3'), 400, 'La contraseña no cumple la política');

      expect(await promesa).toEqual({ ok: false, mensaje: 'La contraseña no cumple la política.' });
    });
  });

  describe('eliminarCuenta', () => {
    it('pide iniciar sesión', async () => {
      expect((await auth.eliminarCuenta('x')).mensaje).toBe('Debes iniciar sesión.');
    });

    it('un administrador no puede eliminar su propia cuenta', async () => {
      iniciarSesionComo('ADMIN');
      const r = await auth.eliminarCuenta(CLAVE_VALIDA);
      expect(r.ok).toBeFalse();
      expect(r.mensaje).toContain('Un administrador no puede eliminar su propia cuenta');
      expect(auth.estaAutenticado()).toBeTrue();
    });

    it('no elimina nada si la contraseña no es correcta', async () => {
      iniciarSesionComo('matias');
      const promesa = auth.eliminarCuenta('Equivocada#1');
      fallar(await siguiente('POST', '/api/auth/login'), 401, 'Usuario o contraseña incorrectos');

      expect(await promesa).toEqual({ ok: false, mensaje: 'La contraseña no es correcta.' });
      expect(auth.estaAutenticado()).toBeTrue();
    });

    it('si la cuenta está bloqueada no la elimina y muestra el motivo', async () => {
      iniciarSesionComo('matias');
      const promesa = auth.eliminarCuenta('Vieja#2026');
      fallar(await siguiente('POST', '/api/auth/login'), 403, 'La cuenta está bloqueada');

      expect(await promesa).toEqual({ ok: false, mensaje: 'La cuenta está bloqueada.' });
      expect(auth.estaAutenticado()).toBeTrue();
    });

    it('con la contraseña confirmada elimina la cuenta y cierra la sesión', async () => {
      iniciarSesionComo('matias');
      const promesa = auth.eliminarCuenta(CLAVE_VALIDA);
      const login = await siguiente('POST', '/api/auth/login');
      expect(login.request.body).toEqual({ usuario: 'matias.soto', password: CLAVE_VALIDA });
      login.flush(loginDto(USUARIOS_DTO()[3]));
      (await siguiente('DELETE', '/api/usuarios/4')).flush(null);

      expect(await promesa).toEqual({ ok: true, mensaje: 'Tu cuenta fue eliminada.', dato: undefined });
      expect(auth.usuarioActual()).toBeNull();
    });

    it('si el backend no la elimina, la sesión sigue abierta', async () => {
      iniciarSesionComo('matias');
      const promesa = auth.eliminarCuenta(CLAVE_VALIDA);
      (await siguiente('POST', '/api/auth/login')).flush(loginDto(USUARIOS_DTO()[3]));
      fallar(await siguiente('DELETE', '/api/usuarios/4'), 409, 'No se pudo eliminar la cuenta');

      expect(await promesa).toEqual({ ok: false, mensaje: 'No se pudo eliminar la cuenta.' });
      expect(auth.usuarioActual()?.id).toBe(4);
    });
  });

  describe('actividadDe', () => {
    beforeEach(async () => {
      await responder(TestBed.inject(TemaRepository).cargar(), 'GET', '/api/temas', hal('temas', TEMAS_DTO()));
    });

    it('cuenta los temas en caché y pide los comentarios del usuario', async () => {
      const promesa = auth.actividadDe(3);
      (await siguiente('GET', '/api/comentarios?usuarioId=3')).flush(
        hal('comentarios', [comentarioDto(1, 1, { usuarioId: 3 }), comentarioDto(2, 4, { usuarioId: 3 })]),
      );
      expect(await promesa).toEqual({ temas: 2, comentarios: 2 });
    });

    it('sin comentarios cuenta cero', async () => {
      const promesa = auth.actividadDe(2);
      (await siguiente('GET', '/api/comentarios?usuarioId=2')).flush(hal('comentarios', []));
      expect(await promesa).toEqual({ temas: 1, comentarios: 0 });
    });

    it('si falla la consulta de comentarios igual devuelve los temas', async () => {
      const promesa = auth.actividadDe(4);
      fallar(await siguiente('GET', '/api/comentarios?usuarioId=4'), 500, 'Error interno');
      expect(await promesa).toEqual({ temas: 2, comentarios: 0 });
    });
  });
});
