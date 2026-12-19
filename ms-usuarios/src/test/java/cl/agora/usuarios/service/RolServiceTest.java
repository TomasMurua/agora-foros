package cl.agora.usuarios.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import cl.agora.usuarios.dto.RolRequest;
import cl.agora.usuarios.dto.RolResponse;
import cl.agora.usuarios.exception.ApiException;
import cl.agora.usuarios.model.Rol;
import cl.agora.usuarios.repository.RolRepository;
import cl.agora.usuarios.repository.UsuarioRepository;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;

@ExtendWith(MockitoExtension.class)
class RolServiceTest {

    @Mock
    private RolRepository rolRepository;
    @Mock
    private UsuarioRepository usuarioRepository;

    private RolService service;

    @BeforeEach
    void setUp() {
        service = new RolService(rolRepository, usuarioRepository);
    }

    @Test
    void listarDevuelveLosRolesOrdenadosPorId() {
        when(rolRepository.findAll(Sort.by("id")))
                .thenReturn(List.of(rol(1L, Rol.ADMIN), rol(2L, Rol.MODERADOR), rol(3L, Rol.USUARIO)));

        List<RolResponse> roles = service.listar();

        assertThat(roles).extracting(RolResponse::nombre).containsExactly(Rol.ADMIN, Rol.MODERADOR, Rol.USUARIO);
    }

    @Test
    void obtenerDevuelveElRolConSuDescripcion() {
        Rol editor = rol(4L, "EDITOR");
        editor.setDescripcion("Edita temas");
        when(rolRepository.findById(4L)).thenReturn(Optional.of(editor));

        assertThat(service.obtener(4L)).isEqualTo(new RolResponse(4L, "EDITOR", "Edita temas"));
    }

    @Test
    void obtenerRolInexistenteDevuelve404() {
        when(rolRepository.findById(9L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.obtener(9L))
                .isInstanceOf(ApiException.class)
                .hasMessage("No existe el rol con id 9")
                .extracting("status").isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void crearGuardaElNombreEnMayusculas() {
        when(rolRepository.existsByNombreIgnoreCase("EDITOR")).thenReturn(false);
        when(rolRepository.save(any(Rol.class))).thenAnswer(inv -> {
            Rol r = inv.getArgument(0);
            r.setId(4L);
            return r;
        });

        RolResponse r = service.crear(new RolRequest(" editor ", "Edita temas"));

        assertThat(r).isEqualTo(new RolResponse(4L, "EDITOR", "Edita temas"));
    }

    @Test
    void crearRolRepetidoDevuelve409() {
        when(rolRepository.existsByNombreIgnoreCase("MODERADOR")).thenReturn(true);

        assertThatThrownBy(() -> service.crear(new RolRequest("moderador", null)))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.CONFLICT);
        verify(rolRepository, never()).save(any());
    }

    @Test
    void unRolBasePuedeCambiarSuDescripcionSinRenombrarse() {
        when(rolRepository.findById(3L)).thenReturn(Optional.of(rol(3L, Rol.USUARIO)));

        RolResponse r = service.actualizar(3L, new RolRequest("usuario", "Participa en los foros"));

        assertThat(r).isEqualTo(new RolResponse(3L, Rol.USUARIO, "Participa en los foros"));
        verify(rolRepository, never()).existsByNombreIgnoreCase(any());
    }

    @Test
    void unRolBaseNoSePuedeRenombrar() {
        when(rolRepository.findById(1L)).thenReturn(Optional.of(rol(1L, Rol.ADMIN)));

        assertThatThrownBy(() -> service.actualizar(1L, new RolRequest("JEFE", null)))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("no se puede renombrar")
                .extracting("status").isEqualTo(HttpStatus.CONFLICT);
    }

    @Test
    void renombrarConUnNombreQueYaExisteDevuelve409() {
        when(rolRepository.findById(4L)).thenReturn(Optional.of(rol(4L, "EDITOR")));
        when(rolRepository.existsByNombreIgnoreCase("REVISOR")).thenReturn(true);

        assertThatThrownBy(() -> service.actualizar(4L, new RolRequest("revisor", null)))
                .isInstanceOf(ApiException.class)
                .hasMessage("Ya existe un rol con el nombre REVISOR");
    }

    @Test
    void unRolPropioSePuedeRenombrar() {
        Rol editor = rol(4L, "EDITOR");
        when(rolRepository.findById(4L)).thenReturn(Optional.of(editor));
        when(rolRepository.existsByNombreIgnoreCase("REVISOR")).thenReturn(false);

        RolResponse r = service.actualizar(4L, new RolRequest("Revisor", "Revisa reportes"));

        assertThat(r.nombre()).isEqualTo("REVISOR");
        assertThat(editor.getDescripcion()).isEqualTo("Revisa reportes");
    }

    @ParameterizedTest
    @ValueSource(strings = {Rol.ADMIN, Rol.MODERADOR, Rol.USUARIO})
    void losRolesBaseNoSePuedenEliminar(String nombre) {
        when(rolRepository.findById(1L)).thenReturn(Optional.of(rol(1L, nombre)));

        assertThatThrownBy(() -> service.eliminar(1L))
                .isInstanceOf(ApiException.class)
                .hasMessage("El rol " + nombre + " es parte del sistema y no se puede eliminar");
        verify(rolRepository, never()).delete(any());
    }

    @Test
    void noSeEliminaUnRolConUnUsuarioAsignado() {
        when(rolRepository.findById(4L)).thenReturn(Optional.of(rol(4L, "EDITOR")));
        when(usuarioRepository.countByRolId(4L)).thenReturn(1L);

        assertThatThrownBy(() -> service.eliminar(4L))
                .isInstanceOf(ApiException.class)
                .hasMessage("No se puede eliminar el rol: tiene un usuario asignado");
    }

    @Test
    void noSeEliminaUnRolConVariosUsuariosAsignados() {
        when(rolRepository.findById(4L)).thenReturn(Optional.of(rol(4L, "EDITOR")));
        when(usuarioRepository.countByRolId(4L)).thenReturn(3L);

        assertThatThrownBy(() -> service.eliminar(4L))
                .isInstanceOf(ApiException.class)
                .hasMessage("No se puede eliminar el rol: tiene 3 usuarios asignados")
                .extracting("status").isEqualTo(HttpStatus.CONFLICT);
        verify(rolRepository, never()).delete(any());
    }

    @Test
    void unRolSinUsuariosSeElimina() {
        Rol editor = rol(4L, "EDITOR");
        when(rolRepository.findById(4L)).thenReturn(Optional.of(editor));
        when(usuarioRepository.countByRolId(4L)).thenReturn(0L);

        service.eliminar(4L);

        verify(rolRepository).delete(editor);
    }

    private static Rol rol(Long id, String nombre) {
        Rol r = new Rol();
        r.setId(id);
        r.setNombre(nombre);
        return r;
    }
}
