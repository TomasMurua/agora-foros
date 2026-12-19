package cl.agora.moderacion.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.nimbusds.jose.jwk.source.ImmutableSecret;
import java.time.Instant;
import javax.crypto.SecretKey;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.JwtValidationException;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;

/** El token tiene que traer el id numérico del usuario; si no, el decodificador lo rechaza y la API responde 401. */
class ClaimUidTest {

    private final JwtConfig config = new JwtConfig();
    private final SecretKey clave = config.jwtSecretKey("una-clave-propia-de-mas-de-32-caracteres-2026", new MockEnvironment());
    private final JwtDecoder decoder = config.jwtDecoder(clave);

    @Test
    void unTokenConUidNumericoSeAcepta() {
        assertThat(decoder.decode(firmar(7L)).getClaimAsString("uid")).isEqualTo("7");
    }

    @Test
    void unTokenSinUidSeRechaza() {
        assertThatThrownBy(() -> decoder.decode(firmar(null)))
                .isInstanceOf(JwtValidationException.class)
                .hasMessageContaining("uid");
    }

    @Test
    void unTokenConUidQueNoEsNumeroSeRechaza() {
        assertThatThrownBy(() -> decoder.decode(firmar("abc")))
                .isInstanceOf(JwtValidationException.class);
    }

    @Test
    void elIdPuedeVenirComoNumeroOComoTextoConDigitos() {
        assertThat(JwtConfig.esIdNumerico(3L)).isTrue();
        assertThat(JwtConfig.esIdNumerico(3)).isTrue();
        assertThat(JwtConfig.esIdNumerico("42")).isTrue();
        assertThat(JwtConfig.esIdNumerico(null)).isFalse();
        assertThat(JwtConfig.esIdNumerico("")).isFalse();
        assertThat(JwtConfig.esIdNumerico("4a")).isFalse();
        assertThat(JwtConfig.esIdNumerico("1234567890123456789")).isFalse();
        assertThat(JwtConfig.esIdNumerico(1.5)).isFalse();
        assertThat(JwtConfig.esIdNumerico(-3L)).isFalse();
        assertThat(JwtConfig.esIdNumerico(0)).isFalse();
        assertThat(JwtConfig.esIdNumerico("007")).isFalse();
    }

    private String firmar(Object uid) {
        JwtClaimsSet.Builder claims = JwtClaimsSet.builder()
                .subject("camila.diaz")
                .issuedAt(Instant.now())
                .expiresAt(Instant.now().plusSeconds(3600))
                .claim("rol", "USUARIO");
        if (uid != null) {
            claims.claim("uid", uid);
        }
        return new NimbusJwtEncoder(new ImmutableSecret<>(clave))
                .encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims.build()))
                .getTokenValue();
    }
}
