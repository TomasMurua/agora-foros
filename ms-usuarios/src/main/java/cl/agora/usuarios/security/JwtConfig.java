package cl.agora.usuarios.security;

import com.nimbusds.jose.jwk.source.ImmutableSecret;
import java.nio.charset.StandardCharsets;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtClaimValidator;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;

/** Tokens JWT firmados con HMAC-SHA256 usando una clave compartida con ms-foro. */
@Slf4j
@Configuration
public class JwtConfig {

    @Bean
    SecretKey jwtSecretKey(@Value("${app.jwt.secret}") String secreto, Environment entorno) {
        byte[] bytes = secreto.getBytes(StandardCharsets.UTF_8);
        if (bytes.length < 32) {
            throw new IllegalStateException("app.jwt.secret debe tener al menos 32 caracteres");
        }
        if (secreto.contains("clave-local-de-desarrollo")) {
            if (entorno.acceptsProfiles(Profiles.of("cloud"))) {
                throw new IllegalStateException(
                        "En el perfil cloud la clave JWT de desarrollo no sirve: defina JWT_SECRET con una clave propia");
            }
            log.warn("Se está usando la clave JWT de desarrollo. Defina JWT_SECRET fuera del entorno local.");
        }
        return new SecretKeySpec(bytes, "HmacSHA256");
    }

    @Bean
    JwtEncoder jwtEncoder(SecretKey jwtSecretKey) {
        return new NimbusJwtEncoder(new ImmutableSecret<>(jwtSecretKey));
    }

    @Bean
    JwtDecoder jwtDecoder(SecretKey jwtSecretKey) {
        NimbusJwtDecoder decoder = NimbusJwtDecoder.withSecretKey(jwtSecretKey).macAlgorithm(MacAlgorithm.HS256).build();
        // Además de la firma y la expiración, el token debe traer el id numérico del usuario (claim uid).
        // Sin esto, un token firmado pero incompleto terminaba en un 500 en vez de un 401.
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(JwtValidators.createDefault(),
                new JwtClaimValidator<Object>("uid", JwtConfig::esIdNumerico)));
        return decoder;
    }

    static boolean esIdNumerico(Object uid) {
        if (uid instanceof Long || uid instanceof Integer) {
            return ((Number) uid).longValue() > 0;
        }
        return uid instanceof String s && s.matches("[1-9]\\d{0,17}");
    }
}
