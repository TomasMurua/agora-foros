package cl.agora.usuarios;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import cl.agora.usuarios.dto.UsuarioActualizarRequest;
import cl.agora.usuarios.dto.UsuarioCrearRequest;
import cl.agora.usuarios.dto.UsuarioResponse;
import cl.agora.usuarios.exception.ApiException;
import cl.agora.usuarios.model.Rol;
import cl.agora.usuarios.model.Usuario;
import cl.agora.usuarios.repository.RolRepository;
import cl.agora.usuarios.repository.UsuarioRepository;
import cl.agora.usuarios.security.UsuarioActual;
import cl.agora.usuarios.service.RolService;
import cl.agora.usuarios.service.UsuarioService;
import java.util.List;
import java.util.Optional;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import jakarta.validation.ValidatorFactory;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

@ExtendWith(MockitoExtension.class)
class UsuarioServiceTest {

    @Mock
    private UsuarioRepository usuarioRepository;
    @Mock
    private RolRepository rolRepository;
    @Mock
    private RolService rolService;

    private UsuarioService service;
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();

    private final UsuarioActual admin = new UsuarioActual(1L, "admin", Rol.ADMIN);
    private final UsuarioActual moderador = new UsuarioActual(2L, "moderador", Rol.MODERADOR);
    private final UsuarioActual camila = new UsuarioActual(3L, "camila.diaz", Rol.USUARIO);

    @BeforeEach
    void setUp() {
        service = new UsuarioService(usuarioRepository, rolRepository, rolService, encoder);
    }

    @Test
    void registroPublicoQuedaConRolUsuarioYClaveCifrada() {
        when(rolRepository.findByNombreIgnoreCase(Rol.USUARIO)).thenReturn(Optional.of(rol(3L, Rol.USUARIO)));
        when(usuarioRepository.save(any(Usuario.class))).thenAnswer(inv -> inv.getArgument(0));

        UsuarioResponse r = service.crear(
                new UsuarioCrearRequest("nuevo.user", "Nuevo@Correo.cl", "Clave2026x", "Nuevo Usuario", null), null);

        assertThat(r.rol()).isEqualTo(Rol.USUARIO);
        assertThat(r.correo()).isEqualTo("nuevo@correo.cl");
        verify(usuarioRepository).save(org.mockito.ArgumentMatchers.argThat(u ->
                !u.getPasswordHash().equals("Clave2026x") && encoder.matches("Clave2026x", u.getPasswordHash())));
    }

    @Test
    void soloUnAdminPuedeElegirElRolAlRegistrar() {
        UsuarioCrearRequest req = new UsuarioCrearRequest("otro", "otro@correo.cl", "Clave2026x", "Otro", 1L);

        assertThatThrownBy(() -> service.crear(req, camila))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.FORBIDDEN);
        verify(usuarioRepository, never()).save(any());
    }

    @Test
    void noPermiteNombreDeUsuarioRepetido() {
        when(usuarioRepository.existsByNombreUsuarioIgnoreCase("camila.diaz")).thenReturn(true);
        UsuarioCrearRequest req = new UsuarioCrearRequest("camila.diaz", "c2@correo.cl", "Clave2026x", "Camila", null);

        assertThatThrownBy(() -> service.crear(req, null))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.CONFLICT);
    }

    @Test
    void unUsuarioNoPuedeCambiarseElRol() {
        UsuarioActualizarRequest req = new UsuarioActualizarRequest(null, null, null, 1L, null);

        assertThatThrownBy(() -> service.actualizar(3L, req, camila))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.FORBIDDEN);
    }

    @Test
    void adminPuedeBloquearOtraCuenta() {
        Usuario u = usuario(3L, "camila.diaz", rol(3L, Rol.USUARIO));
        when(usuarioRepository.findById(3L)).thenReturn(Optional.of(u));

        UsuarioResponse r = service.actualizar(3L, new UsuarioActualizarRequest(null, null, null, null, false), admin);

        assertThat(r.activo()).isFalse();
    }

    @Test
    void unUsuarioNoPuedeEliminarOtraCuenta() {
        assertThatThrownBy(() -> service.eliminar(4L, camila))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.FORBIDDEN);
        verify(usuarioRepository, never()).delete(any());
    }

    @Test
    void laContrasenaNoPuedeContenerElNombreDeUsuario() {
        UsuarioCrearRequest req = new UsuarioCrearRequest("camila.diaz", "nueva@correo.cl", "Camila.Diaz2026!", "Camila Díaz", null);

        assertThatThrownBy(() -> service.crear(req, null))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.BAD_REQUEST);
        verify(usuarioRepository, never()).save(any());
    }

    @Test
    void lasReglasDeLaContrasenaSonLasMismasDelFrontend() {
        try (ValidatorFactory fabrica = Validation.buildDefaultValidatorFactory()) {
            Validator validador = fabrica.getValidator();
            for (String debil : new String[] {"abcdefg1", "SinNumero!", "sin.mayuscula1", "SINMINUSCULA1!", "Con Espacio1!", "Ab1!", "Abcdefghijklmnopqr1!x", "Contraseñá2026"}) {
                assertThat(validador.validateProperty(
                        new UsuarioCrearRequest("nuevo", "n@correo.cl", debil, "Nuevo Usuario", null), "password"))
                        .as(debil).isNotEmpty();
            }
            assertThat(validador.validateProperty(
                    new UsuarioCrearRequest("nuevo", "n@correo.cl", "Clave2026!", "Nuevo Usuario", null), "password")).isEmpty();
            // Como en el frontend, una letra con tilde cuenta como letra y no como carácter especial
            assertThat(validador.validateProperty(
                    new UsuarioCrearRequest("nuevo", "n@correo.cl", "Ñandú2026!", "Nuevo Usuario", null), "password")).isEmpty();
            assertThat(validador.validateProperty(
                    new UsuarioCrearRequest("nuevo", "n@correo.cl", "Clave2026!", "   ", null), "nombreCompleto")).isNotEmpty();
            assertThat(validador.validateProperty(
                    new UsuarioCrearRequest("Nuevo-User", "n@correo.cl", "Clave2026!", "Nuevo Usuario", null), "nombreUsuario"))
                    .isNotEmpty();
        }
    }

    @Test
    void listarNormalizaElFiltroDeRol() {
        when(usuarioRepository.buscarPorRol("MODERADOR"))
                .thenReturn(List.of(usuario(2L, "moderador", rol(2L, Rol.MODERADOR))));

        assertThat(service.listar(" moderador ")).extracting(UsuarioResponse::nombreUsuario).containsExactly("moderador");
    }

    @Test
    void listarSinFiltroOConFiltroVacioBuscaTodos() {
        when(usuarioRepository.buscarPorRol(null)).thenReturn(List.of());

        assertThat(service.listar(null)).isEmpty();
        assertThat(service.listar("   ")).isEmpty();
        verify(usuarioRepository, times(2)).buscarPorRol(null);
    }

    @Test
    void unUsuarioPuedeVerSuPropiaCuenta() {
        when(usuarioRepository.findById(3L)).thenReturn(Optional.of(usuario(3L, "camila.diaz", rol(3L, Rol.USUARIO))));

        assertThat(service.obtener(3L, camila).nombreUsuario()).isEqualTo("camila.diaz");
    }

    @Test
    void adminYModeradorPuedenVerOtraCuenta() {
        when(usuarioRepository.findById(3L)).thenReturn(Optional.of(usuario(3L, "camila.diaz", rol(3L, Rol.USUARIO))));

        assertThat(service.obtener(3L, admin).id()).isEqualTo(3L);
        assertThat(service.obtener(3L, moderador).id()).isEqualTo(3L);
    }

    @Test
    void unUsuarioNoPuedeVerOtraCuenta() {
        assertThatThrownBy(() -> service.obtener(4L, camila))
                .isInstanceOf(ApiException.class)
                .hasMessage("Solo puede consultar su propia cuenta")
                .extracting("status").isEqualTo(HttpStatus.FORBIDDEN);
        verify(usuarioRepository, never()).findById(any());
    }

    @Test
    void obtenerUnaCuentaInexistenteDevuelve404() {
        when(usuarioRepository.findById(99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.obtener(99L, admin))
                .isInstanceOf(ApiException.class)
                .hasMessage("No existe el usuario con id 99")
                .extracting("status").isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void noPermiteCorreoRepetido() {
        when(usuarioRepository.existsByCorreoIgnoreCase("camila.diaz@agora.cl")).thenReturn(true);
        UsuarioCrearRequest req = new UsuarioCrearRequest("camila2", " Camila.Diaz@agora.cl", "Clave2026x!", "Camila", null);

        assertThatThrownBy(() -> service.crear(req, null))
                .isInstanceOf(ApiException.class)
                .hasMessage("El correo camila.diaz@agora.cl ya está registrado")
                .extracting("status").isEqualTo(HttpStatus.CONFLICT);
        verify(usuarioRepository, never()).save(any());
    }

    @Test
    void sinTokenNoSePuedeElegirElRol() {
        UsuarioCrearRequest req = new UsuarioCrearRequest("otro", "otro@correo.cl", "Clave2026x!", "Otro", 1L);

        assertThatThrownBy(() -> service.crear(req, null))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.FORBIDDEN);
        verify(usuarioRepository, never()).save(any());
    }

    @Test
    void unAdminPuedeRegistrarUnModerador() {
        when(rolRepository.findById(2L)).thenReturn(Optional.of(rol(2L, Rol.MODERADOR)));
        when(usuarioRepository.save(any(Usuario.class))).thenAnswer(inv -> inv.getArgument(0));

        UsuarioResponse r = conRolesReales().crear(
                new UsuarioCrearRequest("nuevo.mod", "mod2@correo.cl", "Clave2026x!", " Nuevo Moderador ", 2L), admin);

        assertThat(r.rol()).isEqualTo(Rol.MODERADOR);
        assertThat(r.nombreCompleto()).isEqualTo("Nuevo Moderador");
        assertThat(r.activo()).isTrue();
    }

    @Test
    void sinElRolUsuarioEnLaBaseDeDatosNoSePuedeRegistrar() {
        when(rolRepository.findByNombreIgnoreCase(Rol.USUARIO)).thenReturn(Optional.empty());
        UsuarioCrearRequest req = new UsuarioCrearRequest("nuevo", "nuevo@correo.cl", "Clave2026x!", "Nuevo", null);

        assertThatThrownBy(() -> service.crear(req, null))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("rol USUARIO");
    }

    @Test
    void unUsuarioActualizaSusDatosYSuClave() {
        Usuario u = usuario(3L, "camila.diaz", rol(3L, Rol.USUARIO));
        when(usuarioRepository.findById(3L)).thenReturn(Optional.of(u));
        when(usuarioRepository.existsByCorreoIgnoreCaseAndIdNot("camila.nueva@agora.cl", 3L)).thenReturn(false);

        UsuarioResponse r = service.actualizar(3L,
                new UsuarioActualizarRequest(" Camila.Nueva@agora.cl ", "Nueva#Clave9", " Camila Diaz Rojas ", null, null),
                camila);

        assertThat(r.correo()).isEqualTo("camila.nueva@agora.cl");
        assertThat(r.nombreCompleto()).isEqualTo("Camila Diaz Rojas");
        assertThat(encoder.matches("Nueva#Clave9", u.getPasswordHash())).isTrue();
        assertThat(r.rol()).isEqualTo(Rol.USUARIO);
    }

    @Test
    void sinCamposNoCambiaNada() {
        Usuario u = usuario(3L, "camila.diaz", rol(3L, Rol.USUARIO));
        when(usuarioRepository.findById(3L)).thenReturn(Optional.of(u));

        UsuarioResponse r = service.actualizar(3L, new UsuarioActualizarRequest(null, null, null, null, null), camila);

        assertThat(r.correo()).isEqualTo("camila.diaz@correo.cl");
        assertThat(u.getPasswordHash()).isEqualTo("hash");
    }

    @Test
    void actualizarConElCorreoDeOtraCuentaDevuelve409() {
        when(usuarioRepository.findById(3L)).thenReturn(Optional.of(usuario(3L, "camila.diaz", rol(3L, Rol.USUARIO))));
        when(usuarioRepository.existsByCorreoIgnoreCaseAndIdNot("matias@agora.cl", 3L)).thenReturn(true);

        assertThatThrownBy(() -> service.actualizar(3L,
                new UsuarioActualizarRequest("matias@agora.cl", null, null, null, null), camila))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.CONFLICT);
    }

    @Test
    void laClaveNuevaNoPuedeContenerElNombreDeUsuario() {
        when(usuarioRepository.findById(3L)).thenReturn(Optional.of(usuario(3L, "camila.diaz", rol(3L, Rol.USUARIO))));

        assertThatThrownBy(() -> service.actualizar(3L,
                new UsuarioActualizarRequest(null, "Camila.Diaz9!", null, null, null), camila))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    void unUsuarioNoPuedeModificarOtraCuenta() {
        assertThatThrownBy(() -> service.actualizar(4L,
                new UsuarioActualizarRequest(null, null, "Otro Nombre", null, null), camila))
                .isInstanceOf(ApiException.class)
                .hasMessage("Solo puede modificar su propia cuenta")
                .extracting("status").isEqualTo(HttpStatus.FORBIDDEN);
    }

    @Test
    void unUsuarioNoPuedeCambiarSuEstadoActivo() {
        assertThatThrownBy(() -> service.actualizar(3L, new UsuarioActualizarRequest(null, null, null, null, true), camila))
                .isInstanceOf(ApiException.class)
                .hasMessage("Solo un administrador puede cambiar el rol o bloquear una cuenta");
    }

    @Test
    void unModeradorNoPuedeModificarOtraCuenta() {
        assertThatThrownBy(() -> service.actualizar(3L,
                new UsuarioActualizarRequest(null, null, "Otro Nombre", null, null), moderador))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.FORBIDDEN);
    }

    @Test
    void adminPuedeCambiarElRolDeOtraCuenta() {
        Usuario u = usuario(3L, "camila.diaz", rol(3L, Rol.USUARIO));
        when(usuarioRepository.findById(3L)).thenReturn(Optional.of(u));
        when(rolRepository.findById(2L)).thenReturn(Optional.of(rol(2L, Rol.MODERADOR)));

        assertThat(conRolesReales().actualizar(3L, new UsuarioActualizarRequest(null, null, null, 2L, null), admin).rol())
                .isEqualTo(Rol.MODERADOR);
    }

    @Test
    void asignarUnRolInexistenteDevuelve404() {
        when(usuarioRepository.findById(3L)).thenReturn(Optional.of(usuario(3L, "camila.diaz", rol(3L, Rol.USUARIO))));
        when(rolRepository.findById(9L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> conRolesReales().actualizar(3L,
                new UsuarioActualizarRequest(null, null, null, 9L, null), admin))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void adminNoPuedeCambiarseSuPropioRol() {
        Usuario yo = usuario(1L, "admin", rol(1L, Rol.ADMIN));
        when(usuarioRepository.findById(1L)).thenReturn(Optional.of(yo));
        when(rolRepository.findById(3L)).thenReturn(Optional.of(rol(3L, Rol.USUARIO)));

        assertThatThrownBy(() -> conRolesReales().actualizar(1L,
                new UsuarioActualizarRequest(null, null, null, 3L, null), admin))
                .isInstanceOf(ApiException.class)
                .hasMessage("Un administrador no puede cambiar su propio rol")
                .extracting("status").isEqualTo(HttpStatus.CONFLICT);
        assertThat(yo.getRol().getNombre()).isEqualTo(Rol.ADMIN);
    }

    @Test
    void adminQuePideUnRolInexistenteParaSiMismoRecibe404() {
        when(usuarioRepository.findById(1L)).thenReturn(Optional.of(usuario(1L, "admin", rol(1L, Rol.ADMIN))));
        when(rolRepository.findById(9L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> conRolesReales().actualizar(1L,
                new UsuarioActualizarRequest(null, null, null, 9L, null), admin))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void adminPuedeMandarSuMismoRolAlActualizarSusDatos() {
        Rol admin1 = rol(1L, Rol.ADMIN);
        when(usuarioRepository.findById(1L)).thenReturn(Optional.of(usuario(1L, "admin", admin1)));
        when(rolRepository.findById(1L)).thenReturn(Optional.of(admin1));

        assertThat(conRolesReales().actualizar(1L,
                new UsuarioActualizarRequest(null, null, "Administrador General", 1L, null), admin).rol())
                .isEqualTo(Rol.ADMIN);
    }

    /** Servicio con el RolService real sobre el repositorio simulado, para probar la búsqueda del rol. */
    private UsuarioService conRolesReales() {
        return new UsuarioService(usuarioRepository, rolRepository, new RolService(rolRepository, usuarioRepository), encoder);
    }

    @Test
    void adminNoPuedeBloquearSuPropiaCuenta() {
        Usuario yo = usuario(1L, "admin", rol(1L, Rol.ADMIN));
        when(usuarioRepository.findById(1L)).thenReturn(Optional.of(yo));

        assertThatThrownBy(() -> service.actualizar(1L, new UsuarioActualizarRequest(null, null, null, null, false), admin))
                .isInstanceOf(ApiException.class)
                .hasMessage("Un administrador no puede bloquear su propia cuenta")
                .extracting("status").isEqualTo(HttpStatus.CONFLICT);
        assertThat(yo.getActivo()).isTrue();
    }

    @Test
    void adminPuedeDejarActivaSuPropiaCuenta() {
        when(usuarioRepository.findById(1L)).thenReturn(Optional.of(usuario(1L, "admin", rol(1L, Rol.ADMIN))));

        assertThat(service.actualizar(1L, new UsuarioActualizarRequest(null, null, null, null, true), admin).activo())
                .isTrue();
    }

    @Test
    void unUsuarioPuedeEliminarSuPropiaCuenta() {
        Usuario u = usuario(3L, "camila.diaz", rol(3L, Rol.USUARIO));
        when(usuarioRepository.findById(3L)).thenReturn(Optional.of(u));

        service.eliminar(3L, camila);

        verify(usuarioRepository).delete(u);
    }

    @Test
    void adminPuedeEliminarOtraCuenta() {
        Usuario u = usuario(3L, "camila.diaz", rol(3L, Rol.USUARIO));
        when(usuarioRepository.findById(3L)).thenReturn(Optional.of(u));

        service.eliminar(3L, admin);

        verify(usuarioRepository).delete(u);
    }

    @Test
    void adminNoPuedeEliminarSuPropiaCuenta() {
        when(usuarioRepository.findById(1L)).thenReturn(Optional.of(usuario(1L, "admin", rol(1L, Rol.ADMIN))));

        assertThatThrownBy(() -> service.eliminar(1L, admin))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.CONFLICT);
        verify(usuarioRepository, never()).delete(any());
    }

    @Test
    void eliminarUnaCuentaInexistenteDevuelve404() {
        when(usuarioRepository.findById(99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.eliminar(99L, admin))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.NOT_FOUND);
    }

    private static Rol rol(Long id, String nombre) {
        Rol r = new Rol();
        r.setId(id);
        r.setNombre(nombre);
        return r;
    }

    private static Usuario usuario(Long id, String nombre, Rol rol) {
        Usuario u = new Usuario();
        u.setId(id);
        u.setNombreUsuario(nombre);
        u.setCorreo(nombre + "@correo.cl");
        u.setNombreCompleto(nombre);
        u.setPasswordHash("hash");
        u.setRol(rol);
        u.setActivo(true);
        return u;
    }
}
