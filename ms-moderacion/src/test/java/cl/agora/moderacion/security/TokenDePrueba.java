package cl.agora.moderacion.security;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;

import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor;

/**
 * Token JWT de prueba con los claims que emite ms-usuarios (sub, uid y rol). Los roles se leen con
 * el mismo conversor de SecurityConfig, así las reglas de acceso se prueban tal como funcionan.
 */
public final class TokenDePrueba {

    public static final String VALOR = "token-de-prueba";

    private static final JwtAuthenticationConverter CONVERSOR = new SecurityConfig().jwtAuthenticationConverter();

    private TokenDePrueba() {
    }

    public static JwtRequestPostProcessor de(Long uid, String nombreUsuario, String rol) {
        return jwt()
                .jwt(j -> j.tokenValue(VALOR).subject(nombreUsuario).claim("uid", uid).claim("rol", rol))
                .authorities(token -> CONVERSOR.convert(token).getAuthorities());
    }

    public static JwtRequestPostProcessor admin() {
        return de(1L, "admin", "ADMIN");
    }

    public static JwtRequestPostProcessor moderador() {
        return de(2L, "moderador", "MODERADOR");
    }

    public static JwtRequestPostProcessor usuario() {
        return de(4L, "matias.soto", "USUARIO");
    }
}
