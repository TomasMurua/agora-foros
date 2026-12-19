package cl.agora.moderacion.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import cl.agora.moderacion.dto.SancionActualizarRequest;
import cl.agora.moderacion.dto.SancionRequest;
import cl.agora.moderacion.dto.SancionResponse;
import cl.agora.moderacion.exception.ApiException;
import cl.agora.moderacion.hateoas.EnlacesForo;
import cl.agora.moderacion.hateoas.SancionModelAssembler;
import cl.agora.moderacion.model.TipoAccion;
import cl.agora.moderacion.model.TipoContenido;
import cl.agora.moderacion.security.JsonSecurityHandlers;
import cl.agora.moderacion.security.JwtConfig;
import cl.agora.moderacion.security.SecurityConfig;
import cl.agora.moderacion.security.TokenDePrueba;
import cl.agora.moderacion.security.UsuarioActual;
import cl.agora.moderacion.service.SancionService;
import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(controllers = SancionController.class, properties = {
        "app.foro.url-publica=https://foro.agora.test",
        "app.cors.origenes=http://localhost:4200"})
@Import({SecurityConfig.class, JsonSecurityHandlers.class, JwtConfig.class, SancionModelAssembler.class,
        EnlacesForo.class})
class SancionControllerTest {

    private static final String BANEO = """
            {"tipoContenido":"TEMA","contenidoId":7,"accion":"BANEAR","normaId":1,"motivo":"Venta de cuentas","reporteId":5}
            """;

    private final UsuarioActual moderador = new UsuarioActual(2L, "moderador", "MODERADOR");
    private final UsuarioActual admin = new UsuarioActual(1L, "admin", "ADMIN");

    @Autowired
    private MockMvc mvc;
    @MockitoBean
    private SancionService sancionService;

    @Test
    void elModeradorBaneaConSuTokenYVeLaRespuestaDeMsForo() throws Exception {
        when(sancionService.registrar(any(), any(), any())).thenReturn(baneo("Tema 7 de matias.soto (baneado)"));

        mvc.perform(post("/api/sanciones").with(TokenDePrueba.moderador())
                        .contentType(MediaType.APPLICATION_JSON).content(BANEO))
                .andExpect(status().isCreated())
                .andExpect(header().string(HttpHeaders.LOCATION, "http://localhost/api/sanciones/10"))
                .andExpect(jsonPath("$.resultado").value("Tema 7 de matias.soto (baneado)"))
                .andExpect(jsonPath("$._links.contenido.href").value("https://foro.agora.test/api/temas/7"))
                .andExpect(jsonPath("$._links.norma.href").value("http://localhost/api/normas/1"))
                .andExpect(jsonPath("$._links.reporte.href").value("http://localhost/api/reportes/5"));
        verify(sancionService).registrar(
                new SancionRequest(TipoContenido.TEMA, 7L, TipoAccion.BANEAR, 1L, "Venta de cuentas", 5L),
                moderador, "Bearer " + TokenDePrueba.VALOR);
    }

    @Test
    void unUsuarioNoPuedeSancionar() throws Exception {
        mvc.perform(post("/api/sanciones").with(TokenDePrueba.usuario())
                        .contentType(MediaType.APPLICATION_JSON).content(BANEO))
                .andExpect(status().isForbidden());
        verifyNoInteractions(sancionService);
    }

    @Test
    void sancionarSinTokenDevuelve401() throws Exception {
        mvc.perform(post("/api/sanciones").contentType(MediaType.APPLICATION_JSON).content(BANEO))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("Unauthorized"));
        verifyNoInteractions(sancionService);
    }

    @Test
    void unaSancionIncompletaDevuelve400() throws Exception {
        mvc.perform(post("/api/sanciones").with(TokenDePrueba.moderador()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"tipoContenido\":\"TEMA\",\"contenidoId\":7,\"normaId\":0,\"motivo\":\"   \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detalles.accion").value("La acción es obligatoria (BANEAR o RESTAURAR)"))
                .andExpect(jsonPath("$.detalles.normaId").value("El id de la norma debe ser positivo"))
                .andExpect(jsonPath("$.detalles.motivo").exists());
        verifyNoInteractions(sancionService);
    }

    @Test
    void unaAccionQueNoExisteDevuelve400ConLosValoresPermitidos() throws Exception {
        mvc.perform(post("/api/sanciones").with(TokenDePrueba.moderador()).contentType(MediaType.APPLICATION_JSON)
                        .content(BANEO.replace("BANEAR", "BORRAR")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensaje")
                        .value("El campo 'accion' tiene un valor inválido. Valores permitidos: [BANEAR, RESTAURAR]"));
    }

    @Test
    void siMsForoRechazaElBaneoSeRespondeConSuConflicto() throws Exception {
        when(sancionService.registrar(any(), any(), any())).thenThrow(ApiException.conflicto("El tema ya está baneado"));

        mvc.perform(post("/api/sanciones").with(TokenDePrueba.moderador())
                        .contentType(MediaType.APPLICATION_JSON).content(BANEO))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.mensaje").value("El tema ya está baneado"));
    }

    @Test
    void siMsForoFallaSeResponde502() throws Exception {
        when(sancionService.registrar(any(), any(), any()))
                .thenThrow(new ApiException(HttpStatus.BAD_GATEWAY, "El servicio del foro respondió con un error"));

        mvc.perform(post("/api/sanciones").with(TokenDePrueba.admin())
                        .contentType(MediaType.APPLICATION_JSON).content(BANEO))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.mensaje").value("El servicio del foro respondió con un error"));
    }

    @Test
    void elHistorialSeFiltraPorContenidoYAccion() throws Exception {
        when(sancionService.listar(TipoContenido.COMENTARIO, 4L, TipoAccion.RESTAURAR)).thenReturn(List.of(restauracion()));

        mvc.perform(get("/api/sanciones").with(TokenDePrueba.moderador())
                        .param("tipo", "COMENTARIO").param("contenidoId", "4").param("accion", "RESTAURAR"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$._embedded.sanciones[0].accion").value("RESTAURAR"))
                .andExpect(jsonPath("$._embedded.sanciones[0]._links.norma").doesNotExist())
                .andExpect(jsonPath("$._embedded.sanciones[0]._links.contenido.href")
                        .value("https://foro.agora.test/api/comentarios/4"))
                .andExpect(jsonPath("$._links.self.href")
                        .value("http://localhost/api/sanciones?tipo=COMENTARIO&contenidoId=4&accion=RESTAURAR"));
    }

    @Test
    void unUsuarioNoVeElHistorial() throws Exception {
        mvc.perform(get("/api/sanciones/10").with(TokenDePrueba.usuario()))
                .andExpect(status().isForbidden());
        verifyNoInteractions(sancionService);
    }

    @Test
    void obtenerUnaSancion() throws Exception {
        when(sancionService.obtener(10L)).thenReturn(baneo(null));

        mvc.perform(get("/api/sanciones/10").with(TokenDePrueba.moderador()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.moderador").value("moderador"))
                .andExpect(jsonPath("$.resultado").doesNotExist());
    }

    @Test
    void unaSancionQueNoExisteDevuelve404() throws Exception {
        when(sancionService.obtener(40L)).thenThrow(ApiException.noEncontrado("No existe la sanción con id 40"));

        mvc.perform(get("/api/sanciones/40").with(TokenDePrueba.admin()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.ruta").value("/api/sanciones/40"));
    }

    @Test
    void elAdminCorrigeUnaSancion() throws Exception {
        when(sancionService.actualizar(eq(10L), any(), eq(admin))).thenReturn(baneo(null));

        mvc.perform(put("/api/sanciones/10").with(TokenDePrueba.admin()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"motivo\":\"Venta de cuentas de juegos\",\"normaId\":2}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(10));
        verify(sancionService).actualizar(10L, new SancionActualizarRequest("Venta de cuentas de juegos", 2L), admin);
    }

    @Test
    void elModeradorNoCorrigeNiBorraSanciones() throws Exception {
        mvc.perform(put("/api/sanciones/10").with(TokenDePrueba.moderador()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"motivo\":\"Venta de cuentas de juegos\",\"normaId\":2}"))
                .andExpect(status().isForbidden());
        mvc.perform(delete("/api/sanciones/10").with(TokenDePrueba.moderador()))
                .andExpect(status().isForbidden());
        verifyNoInteractions(sancionService);
    }

    @Test
    void elAdminBorraUnaSancionDelHistorial() throws Exception {
        mvc.perform(delete("/api/sanciones/10").with(TokenDePrueba.admin()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mensaje").value("Sanción 10 eliminada del historial"));
        verify(sancionService).eliminar(10L, admin);
    }

    @Test
    void unaRestriccionDeLaBaseDeDatosDevuelve409() throws Exception {
        doThrow(new DataIntegrityViolationException("ORA-02292: restricción de integridad violada"))
                .when(sancionService).eliminar(10L, admin);

        mvc.perform(delete("/api/sanciones/10").with(TokenDePrueba.admin()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.mensaje").value("La operación viola una restricción de la base de datos"));
    }

    @Test
    void unErrorInesperadoDevuelve500SinDetallesInternos() throws Exception {
        when(sancionService.obtener(10L)).thenThrow(new IllegalStateException("detalle interno"));

        mvc.perform(get("/api/sanciones/10").with(TokenDePrueba.moderador()))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.mensaje").value("Ocurrió un error interno en el servidor"));
    }

    @Test
    void elPreflightDelFrontendSeAceptaSinToken() throws Exception {
        mvc.perform(options("/api/sanciones").header(HttpHeaders.ORIGIN, "http://localhost:4200")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "POST"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "http://localhost:4200"));
    }

    @Test
    void unOrigenNoPermitidoEsRechazado() throws Exception {
        mvc.perform(options("/api/sanciones").header(HttpHeaders.ORIGIN, "https://otro-sitio.test")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "POST"))
                .andExpect(status().isForbidden());
    }

    private static SancionResponse baneo(String resultado) {
        return new SancionResponse(10L, TipoContenido.TEMA, 7L, TipoAccion.BANEAR, 1L, "N1 Respeto", "Venta de cuentas",
                2L, "moderador", 5L, LocalDateTime.of(2026, 11, 2, 10, 0), resultado);
    }

    private static SancionResponse restauracion() {
        return new SancionResponse(11L, TipoContenido.COMENTARIO, 4L, TipoAccion.RESTAURAR, null, null,
                "Apelación aceptada", 2L, "moderador", null, LocalDateTime.of(2026, 11, 3, 10, 0), null);
    }
}
