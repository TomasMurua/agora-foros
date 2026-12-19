package cl.agora.foro.security;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import cl.agora.foro.controller.TemaController;
import cl.agora.foro.dto.TemaResponse;
import cl.agora.foro.hateoas.ComentarioModelAssembler;
import cl.agora.foro.hateoas.TemaModelAssembler;
import cl.agora.foro.model.EstadoTema;
import cl.agora.foro.service.ComentarioService;
import cl.agora.foro.service.TemaService;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

/** Tokens firmados de verdad con HS256, como los que emite ms-usuarios, pasando por el decodificador real. */
@WebMvcTest(TemaController.class)
@Import({SecurityConfig.class, JwtConfig.class, JsonSecurityHandlers.class,
        TemaModelAssembler.class, ComentarioModelAssembler.class})
@TestPropertySource(properties = {
        "app.jwt.secret=clave-de-pruebas-de-ms-foro-con-mas-de-32-caracteres",
        "app.cors.origenes=http://localhost:4200"})
class SeguridadJwtTest {

    private static final UsuarioActual CAMILA = new UsuarioActual(3L, "camila.diaz", "USUARIO");
    private static final UsuarioActual MODERADOR = new UsuarioActual(2L, "moderador", "MODERADOR");

    @Autowired
    private MockMvc mvc;
    @Autowired
    private SecretKey clave;

    @MockitoBean
    private TemaService temaService;
    @MockitoBean
    private ComentarioService comentarioService;

    @Test
    void tokenValidoLlegaAlServicioComoUsuarioActual() throws Exception {
        when(temaService.visualizar(1L, CAMILA, true)).thenReturn(tema(1L, EstadoTema.ABIERTO));

        mvc.perform(get("/api/temas/1").header(HttpHeaders.AUTHORIZATION, bearer(firmar(CAMILA, clave, 3600))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(1));
        verify(temaService).visualizar(1L, CAMILA, true);
    }

    @Test
    void elRolDelTokenRealPermiteBanear() throws Exception {
        when(temaService.cambiarBaneo(7L, true, MODERADOR)).thenReturn(tema(7L, EstadoTema.BANEADO));

        mvc.perform(put("/api/temas/7/baneo").header(HttpHeaders.AUTHORIZATION, bearer(firmar(MODERADOR, clave, 3600)))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"baneado\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("BANEADO"));
    }

    @Test
    void tokenRealDeUsuarioNoPuedeBanear() throws Exception {
        mvc.perform(put("/api/temas/7/baneo").header(HttpHeaders.AUTHORIZATION, bearer(firmar(CAMILA, clave, 3600)))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"baneado\":true}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.mensaje").value("Su rol no tiene permisos para esta operación"));
        verify(temaService, never()).cambiarBaneo(anyLong(), anyBoolean(), any());
    }

    @Test
    void tokenFirmadoConOtraClaveDevuelve401AunqueLaRutaSeaPublica() throws Exception {
        SecretKey otra = new SecretKeySpec(
                "otra-clave-que-no-conoce-el-servicio-de-foro".getBytes(StandardCharsets.UTF_8), "HmacSHA256");

        mvc.perform(get("/api/temas/1").header(HttpHeaders.AUTHORIZATION, bearer(firmar(CAMILA, otra, 3600))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value(401))
                .andExpect(jsonPath("$.mensaje").value("Debe iniciar sesión: falta el token o no es válido"))
                .andExpect(jsonPath("$.ruta").value("/api/temas/1"));
        verify(temaService, never()).visualizar(anyLong(), any(), anyBoolean());
    }

    @Test
    void tokenVencidoDevuelve401() throws Exception {
        mvc.perform(put("/api/temas/7/baneo").header(HttpHeaders.AUTHORIZATION, bearer(firmar(MODERADOR, clave, -3600)))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"baneado\":true}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void tokenMalFormadoDevuelve401() throws Exception {
        mvc.perform(get("/api/temas/1").header(HttpHeaders.AUTHORIZATION, "Bearer esto-no-es-un-jwt"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void corsPermiteElOrigenConfigurado() throws Exception {
        mvc.perform(options("/api/temas")
                        .header(HttpHeaders.ORIGIN, "http://localhost:4200")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "POST")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_HEADERS, "Authorization,Content-Type"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "http://localhost:4200"));
    }

    @Test
    void corsRechazaUnOrigenDesconocido() throws Exception {
        mvc.perform(options("/api/temas")
                        .header(HttpHeaders.ORIGIN, "http://sitio-desconocido.test")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "POST"))
                .andExpect(status().isForbidden())
                .andExpect(header().doesNotExist(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN));
    }

    private static String firmar(UsuarioActual usuario, SecretKey clave, long segundosDeVida) {
        Instant ahora = Instant.now();
        Instant emitido = segundosDeVida > 0 ? ahora : ahora.minus(2, ChronoUnit.HOURS);
        JwtClaimsSet claims = JwtClaimsSet.builder()
                .subject(usuario.nombreUsuario())
                .claim("uid", usuario.id())
                .claim("rol", usuario.rol())
                .issuedAt(emitido)
                .expiresAt(ahora.plusSeconds(segundosDeVida))
                .build();
        NimbusJwtEncoder encoder = new NimbusJwtEncoder(new ImmutableSecret<>(clave));
        return encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims))
                .getTokenValue();
    }

    private static String bearer(String token) {
        return "Bearer " + token;
    }

    private static TemaResponse tema(Long id, EstadoTema estado) {
        return new TemaResponse(id, 1L, "Videojuegos", 3L, "camila.diaz", "Tema " + id,
                "Contenido del tema de prueba", estado, 0L, 0L, null, null);
    }
}
