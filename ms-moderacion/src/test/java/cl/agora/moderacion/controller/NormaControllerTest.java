package cl.agora.moderacion.controller;

import static org.hamcrest.Matchers.notNullValue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import cl.agora.moderacion.dto.NormaRequest;
import cl.agora.moderacion.dto.NormaResponse;
import cl.agora.moderacion.exception.ApiException;
import cl.agora.moderacion.hateoas.NormaModelAssembler;
import cl.agora.moderacion.model.Gravedad;
import cl.agora.moderacion.security.JsonSecurityHandlers;
import cl.agora.moderacion.security.JwtConfig;
import cl.agora.moderacion.security.SecurityConfig;
import cl.agora.moderacion.security.TokenDePrueba;
import cl.agora.moderacion.service.NormaService;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;
import javax.crypto.SecretKey;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataRetrievalFailureException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(NormaController.class)
@Import({SecurityConfig.class, JsonSecurityHandlers.class, JwtConfig.class, NormaModelAssembler.class})
class NormaControllerTest {

    private static final String NORMA_VALIDA = """
            {"codigo":"N6","titulo":"Sin spam","descripcion":"No publicar enlaces comerciales","gravedad":"BAJA"}
            """;

    @Autowired
    private MockMvc mvc;
    @Autowired
    private SecretKey jwtSecretKey;
    @MockitoBean
    private NormaService normaService;

    @Test
    void listarEsPublicoYTraeSusEnlaces() throws Exception {
        when(normaService.listar(true)).thenReturn(List.of(norma(1L, "N1")));

        mvc.perform(get("/api/normas").param("soloActivas", "true"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$._embedded.normas[0].codigo").value("N1"))
                .andExpect(jsonPath("$._embedded.normas[0]._links.self.href").value("http://localhost/api/normas/1"))
                .andExpect(jsonPath("$._links.self.href").value("http://localhost/api/normas?soloActivas=true"));
    }

    @Test
    void obtenerEsPublico() throws Exception {
        when(normaService.obtener(1L)).thenReturn(norma(1L, "N1"));

        mvc.perform(get("/api/normas/1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.titulo").value("Norma N1"))
                .andExpect(jsonPath("$.gravedad").value("MEDIA"))
                .andExpect(jsonPath("$._links.normas.href").value("http://localhost/api/normas?soloActivas=false"));
    }

    @Test
    void unaNormaQueNoExisteDevuelve404EnJson() throws Exception {
        when(normaService.obtener(99L)).thenThrow(ApiException.noEncontrado("No existe la norma con id 99"));

        mvc.perform(get("/api/normas/99"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.error").value("Not Found"))
                .andExpect(jsonPath("$.mensaje").value("No existe la norma con id 99"))
                .andExpect(jsonPath("$.ruta").value("/api/normas/99"))
                .andExpect(jsonPath("$.timestamp", notNullValue()));
    }

    @Test
    void unIdQueNoEsNumeroDevuelve400() throws Exception {
        mvc.perform(get("/api/normas/abc"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensaje").value("El parámetro 'id' tiene un valor inválido"));
        verifyNoInteractions(normaService);
    }

    @Test
    void crearSinTokenDevuelve401() throws Exception {
        mvc.perform(post("/api/normas").contentType(MediaType.APPLICATION_JSON).content(NORMA_VALIDA))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.mensaje").value("Debe iniciar sesión: falta el token o no es válido"))
                .andExpect(jsonPath("$.ruta").value("/api/normas"));
        verifyNoInteractions(normaService);
    }

    @Test
    void unTokenQueNoEsValidoDevuelve401() throws Exception {
        mvc.perform(post("/api/normas").header(HttpHeaders.AUTHORIZATION, "Bearer no-es-un-jwt")
                        .contentType(MediaType.APPLICATION_JSON).content(NORMA_VALIDA))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value(401));
        verifyNoInteractions(normaService);
    }

    @Test
    void unUsuarioNoPuedeCrearNormas() throws Exception {
        mvc.perform(post("/api/normas").with(TokenDePrueba.usuario())
                        .contentType(MediaType.APPLICATION_JSON).content(NORMA_VALIDA))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.mensaje").value("Su rol no tiene permisos para esta operación"));
        verifyNoInteractions(normaService);
    }

    @Test
    void unModeradorTampocoModificaNormas() throws Exception {
        mvc.perform(put("/api/normas/1").with(TokenDePrueba.moderador())
                        .contentType(MediaType.APPLICATION_JSON).content(NORMA_VALIDA))
                .andExpect(status().isForbidden());
        verifyNoInteractions(normaService);
    }

    @Test
    void elAdminCreaUnaNorma() throws Exception {
        when(normaService.crear(any(NormaRequest.class))).thenReturn(norma(6L, "N6"));

        mvc.perform(post("/api/normas").with(TokenDePrueba.admin())
                        .contentType(MediaType.APPLICATION_JSON).content(NORMA_VALIDA))
                .andExpect(status().isCreated())
                .andExpect(header().string(HttpHeaders.LOCATION, "http://localhost/api/normas/6"))
                .andExpect(jsonPath("$.codigo").value("N6"));
        verify(normaService).crear(new NormaRequest("N6", "Sin spam", "No publicar enlaces comerciales", Gravedad.BAJA, null));
    }

    @Test
    void unTokenFirmadoConLaClaveDelServicioEsAceptado() throws Exception {
        when(normaService.crear(any(NormaRequest.class))).thenReturn(norma(6L, "N6"));

        mvc.perform(post("/api/normas").header(HttpHeaders.AUTHORIZATION, "Bearer " + firmar("ADMIN"))
                        .contentType(MediaType.APPLICATION_JSON).content(NORMA_VALIDA))
                .andExpect(status().isCreated());
    }

    @Test
    void unTokenFirmadoDeUsuarioNoAdministraNormas() throws Exception {
        mvc.perform(delete("/api/normas/1").header(HttpHeaders.AUTHORIZATION, "Bearer " + firmar("USUARIO")))
                .andExpect(status().isForbidden());
        verifyNoInteractions(normaService);
    }

    @Test
    void crearConDatosInvalidosDevuelve400ConElDetalleDeCadaCampo() throws Exception {
        mvc.perform(post("/api/normas").with(TokenDePrueba.admin()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"codigo\":\"\",\"titulo\":\"  abc  \",\"descripcion\":\"corta\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensaje").value("La solicitud tiene datos inválidos"))
                .andExpect(jsonPath("$.detalles.codigo", notNullValue()))
                .andExpect(jsonPath("$.detalles.titulo").value("El título debe tener entre 5 y 80 caracteres"))
                .andExpect(jsonPath("$.detalles.descripcion").value("La descripción debe tener entre 10 y 500 caracteres"))
                .andExpect(jsonPath("$.detalles.gravedad").value("La gravedad es obligatoria (BAJA, MEDIA o ALTA)"));
        verifyNoInteractions(normaService);
    }

    @Test
    void unaGravedadQueNoExisteDevuelve400ConLosValoresPermitidos() throws Exception {
        mvc.perform(post("/api/normas").with(TokenDePrueba.admin()).contentType(MediaType.APPLICATION_JSON)
                        .content(NORMA_VALIDA.replace("BAJA", "EXTREMA")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensaje")
                        .value("El campo 'gravedad' tiene un valor inválido. Valores permitidos: [BAJA, MEDIA, ALTA]"));
    }

    @Test
    void unJsonMalFormadoDevuelve400() throws Exception {
        mvc.perform(post("/api/normas").with(TokenDePrueba.admin()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"codigo\":"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensaje").value("El cuerpo de la solicitud no es un JSON válido"));
    }

    @Test
    void elAdminActualizaUnaNorma() throws Exception {
        when(normaService.actualizar(eq(2L), any(NormaRequest.class))).thenReturn(norma(2L, "N6"));

        mvc.perform(put("/api/normas/2").with(TokenDePrueba.admin())
                        .contentType(MediaType.APPLICATION_JSON).content(NORMA_VALIDA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$._links.self.href").value("http://localhost/api/normas/2"));
    }

    @Test
    void actualizarConUnCodigoRepetidoDevuelve409() throws Exception {
        when(normaService.actualizar(eq(2L), any(NormaRequest.class)))
                .thenThrow(ApiException.conflicto("Ya existe otra norma con el código N6"));

        mvc.perform(put("/api/normas/2").with(TokenDePrueba.admin())
                        .contentType(MediaType.APPLICATION_JSON).content(NORMA_VALIDA))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.mensaje").value("Ya existe otra norma con el código N6"));
    }

    @Test
    void elAdminEliminaUnaNorma() throws Exception {
        mvc.perform(delete("/api/normas/5").with(TokenDePrueba.admin()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mensaje").value("Norma 5 eliminada correctamente"));
        verify(normaService).eliminar(5L);
    }

    @Test
    void unMetodoNoSoportadoDevuelve405() throws Exception {
        mvc.perform(patch("/api/normas/1").with(TokenDePrueba.admin()))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(jsonPath("$.mensaje").value("Método PATCH no permitido en esta ruta"));
    }

    @Test
    void unaRutaQueNoExisteDevuelve404() throws Exception {
        mvc.perform(get("/api/no-existe").with(TokenDePrueba.usuario()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.mensaje").value("La ruta solicitada no existe"));
    }

    @Test
    void unaFallaDeLaBaseDeDatosDevuelve500() throws Exception {
        when(normaService.listar(false)).thenThrow(new DataRetrievalFailureException("ORA-03113: fin de archivo"));

        mvc.perform(get("/api/normas"))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.mensaje").value("Ocurrió un error al acceder a la base de datos"));
    }

    private String firmar(String rol) {
        NimbusJwtEncoder encoder = new NimbusJwtEncoder(new ImmutableSecret<>(jwtSecretKey));
        JwtClaimsSet claims = JwtClaimsSet.builder().subject("admin").claim("uid", 1).claim("rol", rol)
                .issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(300)).build();
        return encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims))
                .getTokenValue();
    }

    private static NormaResponse norma(Long id, String codigo) {
        return new NormaResponse(id, codigo, "Norma " + codigo, "Descripción de la norma " + codigo, Gravedad.MEDIA,
                true, LocalDateTime.of(2026, 11, 2, 10, 0));
    }
}
