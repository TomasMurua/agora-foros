package cl.agora.foro.controller;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;

import cl.agora.foro.security.UsuarioActual;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor;

/**
 * Token con los mismos claims que emite ms-usuarios (sub, uid y rol). Los roles se obtienen con el
 * convertidor de SecurityConfig, igual que en la aplicacion.
 */
final class Tokens {

    static final UsuarioActual ADMIN = new UsuarioActual(1L, "admin", "ADMIN");
    static final UsuarioActual MODERADOR = new UsuarioActual(2L, "moderador", "MODERADOR");
    static final UsuarioActual CAMILA = new UsuarioActual(3L, "camila.diaz", "USUARIO");

    private Tokens() {
    }

    static JwtRequestPostProcessor de(UsuarioActual usuario, JwtAuthenticationConverter convertidor) {
        return jwt()
                .jwt(j -> j.subject(usuario.nombreUsuario()).claim("uid", usuario.id()).claim("rol", usuario.rol()))
                .authorities(j -> convertidor.convert(j).getAuthorities());
    }
}
