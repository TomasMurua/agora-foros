package cl.agora.foro.security;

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
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;

class JwtConfigTest {

    private static final String CLAVE_DESARROLLO = "agora-foros-clave-local-de-desarrollo-2026-cambiar";
    private static final String CLAVE_PROPIA = "una-clave-propia-de-produccion-con-largo-suficiente";

    private final JwtConfig config = new JwtConfig();

    @Test
    void unaClaveCortaNoSeAcepta() {
        MockEnvironment entorno = new MockEnvironment();

        assertThatThrownBy(() -> config.jwtSecretKey("corta", entorno))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("al menos 32 caracteres");
    }

    @Test
    void laClaveDeDesarrolloNoSirveEnElPerfilCloud() {
        MockEnvironment entorno = new MockEnvironment();
        entorno.setActiveProfiles("cloud");

        assertThatThrownBy(() -> config.jwtSecretKey(CLAVE_DESARROLLO, entorno))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("perfil cloud");
    }

    @Test
    void laClaveDeDesarrolloSeAceptaFueraDeCloud() {
        SecretKey clave = config.jwtSecretKey(CLAVE_DESARROLLO, new MockEnvironment());

        assertThat(clave.getAlgorithm()).isEqualTo("HmacSHA256");
    }

    @Test
    void unaClavePropiaSeAceptaEnCloud() {
        MockEnvironment entorno = new MockEnvironment();
        entorno.setActiveProfiles("cloud");

        assertThat(config.jwtSecretKey(CLAVE_PROPIA, entorno).getEncoded()).hasSize(CLAVE_PROPIA.length());
    }

    @Test
    void elDecodificadorLeeUnTokenFirmadoConLaMismaClave() {
        SecretKey clave = config.jwtSecretKey(CLAVE_PROPIA, new MockEnvironment());
        JwtDecoder decoder = config.jwtDecoder(clave);
        JwtClaimsSet claims = JwtClaimsSet.builder()
                .subject("camila.diaz").claim("uid", 3L).claim("rol", "USUARIO")
                .issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(600))
                .build();
        String token = new NimbusJwtEncoder(new ImmutableSecret<>(clave))
                .encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims))
                .getTokenValue();

        Jwt jwt = decoder.decode(token);

        assertThat(UsuarioActual.desde(jwt)).isEqualTo(new UsuarioActual(3L, "camila.diaz", "USUARIO"));
    }
}
