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
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;

class JwtConfigTest {

    private static final String CLAVE_PROPIA = "una-clave-propia-de-mas-de-32-caracteres-2026";
    private static final String CLAVE_DESARROLLO = "agora-foros-clave-local-de-desarrollo-2026-cambiar";

    private final JwtConfig config = new JwtConfig();

    @Test
    void unaClaveCortaNoArranca() {
        assertThatThrownBy(() -> config.jwtSecretKey("corta", new MockEnvironment()))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("32 caracteres");
    }

    @Test
    void laClaveDeDesarrolloNoSirveEnElPerfilCloud() {
        MockEnvironment cloud = new MockEnvironment();
        cloud.setActiveProfiles("cloud");

        assertThatThrownBy(() -> config.jwtSecretKey(CLAVE_DESARROLLO, cloud))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("JWT_SECRET");
    }

    @Test
    void laClaveDeDesarrolloSeAceptaEnLocal() {
        SecretKey clave = config.jwtSecretKey(CLAVE_DESARROLLO, new MockEnvironment());

        assertThat(clave.getAlgorithm()).isEqualTo("HmacSHA256");
    }

    @Test
    void elDecoderValidaTokensFirmadosConLaMismaClave() {
        SecretKey clave = config.jwtSecretKey(CLAVE_PROPIA, new MockEnvironment());
        JwtDecoder decoder = config.jwtDecoder(clave);

        Jwt jwt = decoder.decode(firmar(clave));

        assertThat(jwt.getSubject()).isEqualTo("moderador");
        assertThat(jwt.getClaimAsString("rol")).isEqualTo("MODERADOR");
    }

    @Test
    void elDecoderRechazaTokensFirmadosConOtraClave() {
        SecretKey clave = config.jwtSecretKey(CLAVE_PROPIA, new MockEnvironment());
        SecretKey otra = config.jwtSecretKey(CLAVE_PROPIA + "-otra", new MockEnvironment());
        JwtDecoder decoder = config.jwtDecoder(clave);

        assertThatThrownBy(() -> decoder.decode(firmar(otra))).isInstanceOf(JwtException.class);
    }

    private static String firmar(SecretKey clave) {
        NimbusJwtEncoder encoder = new NimbusJwtEncoder(new ImmutableSecret<>(clave));
        JwtClaimsSet claims = JwtClaimsSet.builder().subject("moderador").claim("uid", 2).claim("rol", "MODERADOR")
                .issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(300)).build();
        return encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims))
                .getTokenValue();
    }
}
