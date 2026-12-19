package cl.agora.usuarios.model;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDateTime;
import org.junit.jupiter.api.Test;

class UsuarioTest {

    @Test
    void alGuardarseCompletaLaFechaDeRegistroYElEstado() {
        Usuario u = new Usuario();
        u.setActivo(null);

        u.antesDeGuardar();

        assertThat(u.getFechaRegistro()).isNotNull();
        assertThat(u.getActivo()).isTrue();
    }

    @Test
    void alGuardarseRespetaLosValoresQueYaTenia() {
        LocalDateTime fecha = LocalDateTime.of(2026, 11, 2, 10, 30);
        Usuario u = new Usuario();
        u.setFechaRegistro(fecha);
        u.setActivo(false);

        u.antesDeGuardar();

        assertThat(u.getFechaRegistro()).isEqualTo(fecha);
        assertThat(u.getActivo()).isFalse();
    }

    @Test
    void tieneRolComparaElNombreDelRol() {
        Rol moderador = new Rol();
        moderador.setNombre(Rol.MODERADOR);
        Usuario u = new Usuario();

        assertThat(u.tieneRol(Rol.MODERADOR)).isFalse();
        u.setRol(moderador);
        assertThat(u.tieneRol(Rol.MODERADOR)).isTrue();
        assertThat(u.tieneRol(Rol.ADMIN)).isFalse();
    }
}
