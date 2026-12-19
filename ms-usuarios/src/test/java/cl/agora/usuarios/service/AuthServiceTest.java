package cl.agora.usuarios.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

import cl.agora.usuarios.dto.LoginRequest;
import cl.agora.usuarios.dto.LoginResponse;
import cl.agora.usuarios.exception.ApiException;
import cl.agora.usuarios.model.Rol;
import cl.agora.usuarios.model.Usuario;
import cl.agora.usuarios.repository.UsuarioRepository;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    private static final SecretKey CLAVE = new SecretKeySpec(
            "clave-de-pruebas-para-firmar-tokens-hs256".getBytes(StandardCharsets.UTF_8), "HmacSHA256");

    @Mock
    private UsuarioRepository usuarioRepository;

    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder(4);
    private final JwtDecoder decoder = NimbusJwtDecoder.withSecretKey(CLAVE).macAlgorithm(MacAlgorithm.HS256).build();
    private AuthService service;
    private Usuario camila;

    @BeforeEach
    void setUp() {
        service = new AuthService(usuarioRepository, encoder, new NimbusJwtEncoder(new ImmutableSecret<>(CLAVE)), 120);
        Rol rol = new Rol();
        rol.setId(3L);
        rol.setNombre(Rol.USUARIO);
        camila = new Usuario();
        camila.setId(3L);
        camila.setNombreUsuario("camila.diaz");
        camila.setCorreo("camila.diaz@agora.cl");
        camila.setNombreCompleto("Camila Diaz");
        camila.setPasswordHash(encoder.encode("Usuario2026!"));
        camila.setRol(rol);
        camila.setActivo(true);
    }

    @Test
    void loginCorrectoEntregaUnTokenFirmadoConLosDatosDelUsuario() {
        when(usuarioRepository.buscarPorLogin("camila.diaz")).thenReturn(Optional.of(camila));
        Instant antes = Instant.now();

        LoginResponse r = service.login(new LoginRequest("  camila.diaz ", "Usuario2026!"));

        assertThat(r.tipo()).isEqualTo("Bearer");
        assertThat(r.usuario().nombreUsuario()).isEqualTo("camila.diaz");
        assertThat(r.usuario().rol()).isEqualTo(Rol.USUARIO);
        assertThat(r.expiraEn()).isBetween(antes.plus(Duration.ofMinutes(120)), Instant.now().plus(Duration.ofMinutes(120)));

        Jwt jwt = decoder.decode(r.token());
        assertThat(jwt.getSubject()).isEqualTo("camila.diaz");
        assertThat(jwt.getClaimAsString("iss")).isEqualTo("ms-usuarios");
        assertThat(jwt.getClaimAsString("rol")).isEqualTo(Rol.USUARIO);
        assertThat(((Number) jwt.getClaim("uid")).longValue()).isEqualTo(3L);
        assertThat(jwt.getHeaders()).containsEntry("alg", "HS256");
    }

    @Test
    void claveIncorrectaDevuelve401() {
        when(usuarioRepository.buscarPorLogin("camila.diaz")).thenReturn(Optional.of(camila));

        assertThatThrownBy(() -> service.login(new LoginRequest("camila.diaz", "OtraClave1!")))
                .isInstanceOf(ApiException.class)
                .hasMessage("Usuario o contraseña incorrectos")
                .extracting("status").isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void usuarioInexistenteRecibeElMismoMensajeQueUnaClaveIncorrecta() {
        when(usuarioRepository.buscarPorLogin("nadie")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.login(new LoginRequest("nadie", "Usuario2026!")))
                .isInstanceOf(ApiException.class)
                .hasMessage("Usuario o contraseña incorrectos")
                .extracting("status").isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void unaCuentaBloqueadaNoPuedeIniciarSesion() {
        camila.setActivo(false);
        when(usuarioRepository.buscarPorLogin("camila.diaz@agora.cl")).thenReturn(Optional.of(camila));

        assertThatThrownBy(() -> service.login(new LoginRequest("camila.diaz@agora.cl", "Usuario2026!")))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("bloqueada")
                .extracting("status").isEqualTo(HttpStatus.FORBIDDEN);
    }
}
