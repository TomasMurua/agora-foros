package cl.agora.usuarios.security;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;

class UsuarioActualTest {

    @Test
    void sinTokenNoHayUsuarioActual() {
        assertThat(UsuarioActual.desde(null)).isNull();
    }

    @Test
    void leeElIdElNombreYElRolDelToken() {
        UsuarioActual actual = UsuarioActual.desde(token(3L));

        assertThat(actual).isEqualTo(new UsuarioActual(3L, "camila.diaz", "USUARIO"));
    }

    @Test
    void aceptaElIdComoTexto() {
        assertThat(UsuarioActual.desde(token("7")).id()).isEqualTo(7L);
    }

    @Test
    void reconoceCadaRol() {
        UsuarioActual admin = new UsuarioActual(1L, "admin", "ADMIN");
        UsuarioActual moderador = new UsuarioActual(2L, "mod", "MODERADOR");
        UsuarioActual usuario = new UsuarioActual(3L, "camila.diaz", "USUARIO");

        assertThat(admin.esAdmin()).isTrue();
        assertThat(admin.esModerador()).isFalse();
        assertThat(moderador.esModerador()).isTrue();
        assertThat(moderador.esAdmin()).isFalse();
        assertThat(usuario.esAdmin()).isFalse();
        assertThat(usuario.esModerador()).isFalse();
    }

    @Test
    void esElMismoComparaPorId() {
        UsuarioActual actual = new UsuarioActual(3L, "camila.diaz", "USUARIO");

        assertThat(actual.esElMismo(3L)).isTrue();
        assertThat(actual.esElMismo(4L)).isFalse();
        assertThat(new UsuarioActual(null, "x", "USUARIO").esElMismo(3L)).isFalse();
    }

    private static Jwt token(Object uid) {
        return Jwt.withTokenValue("token")
                .header("alg", "HS256")
                .subject("camila.diaz")
                .claim("uid", uid)
                .claim("rol", "USUARIO")
                .build();
    }
}
