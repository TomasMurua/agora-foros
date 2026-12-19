package cl.agora.usuarios.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import javax.crypto.SecretKey;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.JwtException;

class JwtConfigTest {

    private static final String CLAVE_DESARROLLO = "agora-foros-clave-local-de-desarrollo-2026-cambiar";
    private static final String CLAVE_PROPIA = "una-clave-propia-de-produccion-con-32-o-mas";

    private final JwtConfig config = new JwtConfig();

    @Test
    void unaClaveDeMenosDe32CaracteresNoSePermite() {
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
    void laClaveDeDesarrolloSeAceptaEnLocal() {
        SecretKey clave = config.jwtSecretKey(CLAVE_DESARROLLO, new MockEnvironment());

        assertThat(clave.getAlgorithm()).isEqualTo("HmacSHA256");
    }

    @Test
    void unaClavePropiaSeAceptaEnElPerfilCloud() {
        MockEnvironment entorno = new MockEnvironment();
        entorno.setActiveProfiles("cloud");

        assertThat(config.jwtSecretKey(CLAVE_PROPIA, entorno).getEncoded()).hasSize(CLAVE_PROPIA.length());
    }

    @Test
    void unTokenFirmadoConLaClaveSeValidaYConOtraClaveSeRechaza() {
        SecretKey clave = config.jwtSecretKey(CLAVE_PROPIA, new MockEnvironment());
        SecretKey otra = config.jwtSecretKey(CLAVE_DESARROLLO, new MockEnvironment());
        JwtDecoder decoder = config.jwtDecoder(clave);

        String valido = firmar(config.jwtEncoder(clave));
        String ajeno = firmar(config.jwtEncoder(otra));

        assertThat(decoder.decode(valido).getSubject()).isEqualTo("camila.diaz");
        assertThatThrownBy(() -> decoder.decode(ajeno)).isInstanceOf(JwtException.class);
    }

    private static String firmar(JwtEncoder encoder) {
        Instant ahora = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder()
                .subject("camila.diaz")
                .issuedAt(ahora)
                .expiresAt(ahora.plusSeconds(600))
                .claim("uid", 3L)
                .claim("rol", "USUARIO")
                .build();
        return encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims)).getTokenValue();
    }
}
