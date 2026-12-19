package cl.agora.moderacion.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import cl.agora.moderacion.dto.ReporteCrearRequest;
import cl.agora.moderacion.dto.ReporteResolverRequest;
import cl.agora.moderacion.dto.ReporteResponse;
import cl.agora.moderacion.exception.ApiException;
import cl.agora.moderacion.hateoas.EnlacesForo;
import cl.agora.moderacion.hateoas.ReporteModelAssembler;
import cl.agora.moderacion.model.EstadoReporte;
import cl.agora.moderacion.model.TipoContenido;
import cl.agora.moderacion.security.JsonSecurityHandlers;
import cl.agora.moderacion.security.JwtConfig;
import cl.agora.moderacion.security.SecurityConfig;
import cl.agora.moderacion.security.TokenDePrueba;
import cl.agora.moderacion.security.UsuarioActual;
import cl.agora.moderacion.service.ReporteService;
import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(controllers = ReporteController.class, properties = "app.foro.url-publica=https://foro.agora.test/")
@Import({SecurityConfig.class, JsonSecurityHandlers.class, JwtConfig.class, ReporteModelAssembler.class,
        EnlacesForo.class})
class ReporteControllerTest {

    private static final String REPORTE_VALIDO = """
            {"tipoContenido":"COMENTARIO","contenidoId":3,"normaId":1,"motivo":"  Lenguaje ofensivo en el comentario  "}
            """;

    private final UsuarioActual matias = new UsuarioActual(4L, "matias.soto", "USUARIO");
    private final UsuarioActual moderador = new UsuarioActual(2L, "moderador", "MODERADOR");

    @Autowired
    private MockMvc mvc;
    @MockitoBean
    private ReporteService reporteService;

    @Test
    void unUsuarioReportaConSuTokenYQuedaElEnlaceAlForo() throws Exception {
        when(reporteService.crear(any(), any(), any())).thenReturn(reporte(EstadoReporte.PENDIENTE));

        mvc.perform(post("/api/reportes").with(TokenDePrueba.usuario())
                        .contentType(MediaType.APPLICATION_JSON).content(REPORTE_VALIDO))
                .andExpect(status().isCreated())
                .andExpect(header().string(HttpHeaders.LOCATION, "http://localhost/api/reportes/8"))
                .andExpect(jsonPath("$.estado").value("PENDIENTE"))
                .andExpect(jsonPath("$._links.norma.href").value("http://localhost/api/normas/1"))
                .andExpect(jsonPath("$._links.contenido.href").value("https://foro.agora.test/api/comentarios/3"));
        verify(reporteService).crear(
                new ReporteCrearRequest(TipoContenido.COMENTARIO, 3L, 1L, "Lenguaje ofensivo en el comentario"),
                matias, "Bearer " + TokenDePrueba.VALOR);
    }

    @Test
    void reportarSinTokenDevuelve401() throws Exception {
        mvc.perform(post("/api/reportes").contentType(MediaType.APPLICATION_JSON).content(REPORTE_VALIDO))
                .andExpect(status().isUnauthorized());
        verifyNoInteractions(reporteService);
    }

    @Test
    void unReporteIncompletoDevuelve400() throws Exception {
        mvc.perform(post("/api/reportes").with(TokenDePrueba.usuario()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"tipoContenido\":\"TEMA\",\"contenidoId\":-1,\"motivo\":\"corto\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detalles.contenidoId").value("El id del contenido debe ser positivo"))
                .andExpect(jsonPath("$.detalles.normaId").value("Indique la norma que no se cumple"))
                .andExpect(jsonPath("$.detalles.motivo").value("El motivo debe tener entre 10 y 300 caracteres"));
        verifyNoInteractions(reporteService);
    }

    @Test
    void siElContenidoNoExisteEnElForoDevuelve404() throws Exception {
        when(reporteService.crear(any(), any(), any()))
                .thenThrow(ApiException.noEncontrado("No existe el comentario con id 3 en el foro"));

        mvc.perform(post("/api/reportes").with(TokenDePrueba.usuario())
                        .contentType(MediaType.APPLICATION_JSON).content(REPORTE_VALIDO))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.mensaje").value("No existe el comentario con id 3 en el foro"));
    }

    @Test
    void siMsForoNoRespondeDevuelve503() throws Exception {
        when(reporteService.crear(any(), any(), any())).thenThrow(new ApiException(HttpStatus.SERVICE_UNAVAILABLE,
                "El servicio del foro no responde. Intente de nuevo en unos minutos"));

        mvc.perform(post("/api/reportes").with(TokenDePrueba.usuario())
                        .contentType(MediaType.APPLICATION_JSON).content(REPORTE_VALIDO))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("Service Unavailable"));
    }

    @Test
    void unUsuarioNoVeLaBandejaDeModeracion() throws Exception {
        mvc.perform(get("/api/reportes").with(TokenDePrueba.usuario()))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.mensaje").value("Su rol no tiene permisos para esta operación"));
        verifyNoInteractions(reporteService);
    }

    @Test
    void elModeradorFiltraLaBandeja() throws Exception {
        when(reporteService.listar(EstadoReporte.PENDIENTE, TipoContenido.COMENTARIO, 3L))
                .thenReturn(List.of(reporte(EstadoReporte.PENDIENTE)));

        mvc.perform(get("/api/reportes").with(TokenDePrueba.moderador())
                        .param("estado", "PENDIENTE").param("tipo", "COMENTARIO").param("contenidoId", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$._embedded.reportes[0].id").value(8))
                .andExpect(jsonPath("$._links.self.href")
                        .value("http://localhost/api/reportes?estado=PENDIENTE&tipo=COMENTARIO&contenidoId=3"));
    }

    @Test
    void unEstadoQueNoExisteEnElFiltroDevuelve400() throws Exception {
        mvc.perform(get("/api/reportes").with(TokenDePrueba.moderador()).param("estado", "ABIERTO"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensaje").value("El parámetro 'estado' tiene un valor inválido"));
        verifyNoInteractions(reporteService);
    }

    @Test
    void cadaUsuarioVeSusReportes() throws Exception {
        when(reporteService.mios(matias)).thenReturn(List.of(reporte(EstadoReporte.DESCARTADO)));

        mvc.perform(get("/api/reportes/mios").with(TokenDePrueba.usuario()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$._embedded.reportes[0].estado").value("DESCARTADO"))
                .andExpect(jsonPath("$._links.self.href").value("http://localhost/api/reportes/mios"));
    }

    @Test
    void elAutorVeSuReporte() throws Exception {
        when(reporteService.obtener(8L, matias)).thenReturn(reporte(EstadoReporte.PENDIENTE));

        mvc.perform(get("/api/reportes/8").with(TokenDePrueba.usuario()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reportadoPor").value("matias.soto"));
    }

    @Test
    void unReporteAjenoDevuelve403() throws Exception {
        when(reporteService.obtener(8L, matias)).thenThrow(ApiException.prohibido("Solo puede ver sus propios reportes"));

        mvc.perform(get("/api/reportes/8").with(TokenDePrueba.usuario()))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.mensaje").value("Solo puede ver sus propios reportes"));
    }

    @Test
    void elModeradorResuelveUnReporte() throws Exception {
        when(reporteService.resolver(eq(8L), any(), eq(moderador))).thenReturn(reporte(EstadoReporte.RESUELTO));

        mvc.perform(put("/api/reportes/8").with(TokenDePrueba.moderador()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"estado\":\"RESUELTO\",\"observacion\":\"  Se baneó el comentario  \"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("RESUELTO"));
        verify(reporteService).resolver(8L, new ReporteResolverRequest(EstadoReporte.RESUELTO, "Se baneó el comentario"),
                moderador);
    }

    @Test
    void unUsuarioNoResuelveReportes() throws Exception {
        mvc.perform(put("/api/reportes/8").with(TokenDePrueba.usuario()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"estado\":\"RESUELTO\"}"))
                .andExpect(status().isForbidden());
        verifyNoInteractions(reporteService);
    }

    @Test
    void resolverSinEstadoDevuelve400() throws Exception {
        mvc.perform(put("/api/reportes/8").with(TokenDePrueba.moderador()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"observacion\":\"Sin estado\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detalles.estado").value("El estado es obligatorio (RESUELTO o DESCARTADO)"));
    }

    @Test
    void resolverUnReporteYaRevisadoDevuelve409() throws Exception {
        when(reporteService.resolver(eq(8L), any(), any()))
                .thenThrow(ApiException.conflicto("El reporte 8 ya fue revisado (RESUELTO)"));

        mvc.perform(put("/api/reportes/8").with(TokenDePrueba.admin()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"estado\":\"DESCARTADO\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.mensaje").value("El reporte 8 ya fue revisado (RESUELTO)"));
    }

    @Test
    void elAutorRetiraSuReporte() throws Exception {
        mvc.perform(delete("/api/reportes/8").with(TokenDePrueba.usuario()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mensaje").value("Reporte 8 eliminado correctamente"));
        verify(reporteService).eliminar(8L, matias);
    }

    private static ReporteResponse reporte(EstadoReporte estado) {
        return new ReporteResponse(8L, TipoContenido.COMENTARIO, 3L, 1L, "N1 Respeto entre usuarios",
                "Lenguaje ofensivo en el comentario", 4L, "matias.soto", estado,
                estado == EstadoReporte.PENDIENTE ? null : "moderador", null,
                LocalDateTime.of(2026, 11, 2, 10, 0), null);
    }
}
