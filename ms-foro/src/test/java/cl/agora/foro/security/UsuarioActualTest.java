package cl.agora.foro.security;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;

class UsuarioActualTest {

    @Test
    void sinTokenNoHayUsuario() {
        assertThat(UsuarioActual.desde(null)).isNull();
    }

    @Test
    void leeElUidNumericoElSujetoYElRol() {
        Jwt jwt = token(4L, "matias.soto", "USUARIO");

        assertThat(UsuarioActual.desde(jwt)).isEqualTo(new UsuarioActual(4L, "matias.soto", "USUARIO"));
    }

    @Test
    void aceptaElUidComoTexto() {
        Jwt jwt = token("7", "fernanda.lagos", "USUARIO");

        assertThat(UsuarioActual.desde(jwt).id()).isEqualTo(7L);
    }

    @Test
    void soloAdminYModeradorPuedenModerar() {
        UsuarioActual admin = new UsuarioActual(1L, "admin", "ADMIN");
        UsuarioActual moderador = new UsuarioActual(2L, "moderador", "MODERADOR");
        UsuarioActual usuario = new UsuarioActual(3L, "camila.diaz", "USUARIO");

        assertThat(admin.esAdmin()).isTrue();
        assertThat(admin.esModerador()).isFalse();
        assertThat(admin.puedeModerar()).isTrue();
        assertThat(moderador.esAdmin()).isFalse();
        assertThat(moderador.esModerador()).isTrue();
        assertThat(moderador.puedeModerar()).isTrue();
        assertThat(usuario.puedeModerar()).isFalse();
    }

    @Test
    void esElMismoComparaPorId() {
        UsuarioActual camila = new UsuarioActual(3L, "camila.diaz", "USUARIO");

        assertThat(camila.esElMismo(3L)).isTrue();
        assertThat(camila.esElMismo(4L)).isFalse();
        assertThat(camila.esElMismo(null)).isFalse();
        assertThat(new UsuarioActual(null, "anonimo", "USUARIO").esElMismo(3L)).isFalse();
    }

    private static Jwt token(Object uid, String sujeto, String rol) {
        return Jwt.withTokenValue("token")
                .header("alg", "HS256")
                .subject(sujeto)
                .claim("uid", uid)
                .claim("rol", rol)
                .build();
    }
}
