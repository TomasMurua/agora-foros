package cl.agora.foro.controller;

import static cl.agora.foro.controller.Tokens.ADMIN;
import static cl.agora.foro.controller.Tokens.CAMILA;
import static cl.agora.foro.controller.Tokens.MODERADOR;
import static org.hamcrest.Matchers.endsWith;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import cl.agora.foro.dto.ComentarioRequest;
import cl.agora.foro.dto.ComentarioResponse;
import cl.agora.foro.dto.TemaActualizarRequest;
import cl.agora.foro.dto.TemaCrearRequest;
import cl.agora.foro.dto.TemaResponse;
import cl.agora.foro.exception.ApiException;
import cl.agora.foro.hateoas.ComentarioModelAssembler;
import cl.agora.foro.hateoas.TemaModelAssembler;
import cl.agora.foro.model.EstadoTema;
import cl.agora.foro.security.JsonSecurityHandlers;
import cl.agora.foro.security.JwtConfig;
import cl.agora.foro.security.SecurityConfig;
import cl.agora.foro.service.ComentarioService;
import cl.agora.foro.service.TemaService;
import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(TemaController.class)
@Import({SecurityConfig.class, JwtConfig.class, JsonSecurityHandlers.class,
        TemaModelAssembler.class, ComentarioModelAssembler.class})
class TemaControllerTest {

    private static final LocalDateTime FECHA = LocalDateTime.of(2026, 12, 1, 10, 30);

    @Autowired
    private MockMvc mvc;
    @Autowired
    private JwtAuthenticationConverter convertidor;

    @MockitoBean
    private TemaService temaService;
    @MockitoBean
    private ComentarioService comentarioService;

    @Test
    void buscarSinTokenEsPublicoYTraeEnlaces() throws Exception {
        when(temaService.buscar(null, null, null, null, null)).thenReturn(List.of(tema(1L, EstadoTema.ABIERTO)));

        mvc.perform(get("/api/temas"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$._embedded.temas[0].id").value(1))
                .andExpect(jsonPath("$._embedded.temas[0].titulo").value("Torneo de diciembre"))
                .andExpect(jsonPath("$._embedded.temas[0]._links.self.href").value(endsWith("/api/temas/1{?sumarVisita}")))
                .andExpect(jsonPath("$._embedded.temas[0]._links.self.templated").value(true))
                .andExpect(jsonPath("$._embedded.temas[0]._links.comentarios.href").value(endsWith("/api/temas/1/comentarios")))
                .andExpect(jsonPath("$._embedded.temas[0]._links.categoria.href").value(endsWith("/api/categorias/2")))
                .andExpect(jsonPath("$._links.self.href").value(endsWith("/api/temas{?q,categoriaId,autor,estado}")));
    }

    @Test
    void buscarPasaLosFiltrosYElUsuarioDelToken() throws Exception {
        when(temaService.buscar("torneo", 2L, "camila.diaz", EstadoTema.ABIERTO, MODERADOR))
                .thenReturn(List.of(tema(1L, EstadoTema.ABIERTO)));

        mvc.perform(get("/api/temas").with(Tokens.de(MODERADOR, convertidor))
                        .param("q", "torneo").param("categoriaId", "2")
                        .param("autor", "camila.diaz").param("estado", "ABIERTO"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$._embedded.temas.length()").value(1))
                .andExpect(jsonPath("$._links.self.href").value(endsWith("estado=ABIERTO")));
    }

    @Test
    void buscarConEstadoInexistenteDevuelve400() throws Exception {
        mvc.perform(get("/api/temas").param("estado", "PERDIDO"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensaje").value("El parámetro 'estado' tiene un valor inválido"))
                .andExpect(jsonPath("$.ruta").value("/api/temas"));
    }

    @Test
    void popularesUsaCincoPorDefecto() throws Exception {
        when(temaService.masVistos(5)).thenReturn(List.of(tema(1L, EstadoTema.ABIERTO)));
        when(temaService.masVistos(3)).thenReturn(List.of());

        mvc.perform(get("/api/temas/populares"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$._embedded.temas[0].id").value(1));
        mvc.perform(get("/api/temas/populares").param("limite", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$._links.self.href").value(endsWith("/api/temas/populares?limite=3")));
    }

    @Test
    void visualizarSumaVisitaSalvoQueSePidaLoContrario() throws Exception {
        when(temaService.visualizar(eq(1L), isNull(), anyBoolean())).thenReturn(tema(1L, EstadoTema.ABIERTO));

        mvc.perform(get("/api/temas/1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(1))
                .andExpect(jsonPath("$.categoria").value("Videojuegos"))
                .andExpect(jsonPath("$._links.self.href").value(endsWith("/api/temas/1{?sumarVisita}")));
        verify(temaService).visualizar(1L, null, true);

        mvc.perform(get("/api/temas/1").param("sumarVisita", "false"))
                .andExpect(status().isOk());
        verify(temaService).visualizar(1L, null, false);
    }

    @Test
    void visualizarTemaInexistenteDevuelve404EnJson() throws Exception {
        when(temaService.visualizar(eq(9L), any(), anyBoolean()))
                .thenThrow(ApiException.noEncontrado("No existe el tema con id 9"));

        mvc.perform(get("/api/temas/9").with(Tokens.de(CAMILA, convertidor)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.error").value("Not Found"))
                .andExpect(jsonPath("$.mensaje").value("No existe el tema con id 9"))
                .andExpect(jsonPath("$.ruta").value("/api/temas/9"))
                .andExpect(jsonPath("$.timestamp").exists());
    }

    @Test
    void idNoNumericoDevuelve400() throws Exception {
        mvc.perform(get("/api/temas/abc"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensaje").value("El parámetro 'id' tiene un valor inválido"));
    }

    @Test
    void publicarSinTokenDevuelve401EnJson() throws Exception {
        mvc.perform(post("/api/temas").contentType(MediaType.APPLICATION_JSON).content(temaValido()))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string("Content-Type", "application/json;charset=UTF-8"))
                .andExpect(jsonPath("$.status").value(401))
                .andExpect(jsonPath("$.error").value("Unauthorized"))
                .andExpect(jsonPath("$.mensaje").value("Debe iniciar sesión: falta el token o no es válido"))
                .andExpect(jsonPath("$.ruta").value("/api/temas"));
        verify(temaService, never()).publicar(any(), any());
    }

    @Test
    void publicarDevuelve201ConLocationYElAutorDelToken() throws Exception {
        when(temaService.publicar(any(TemaCrearRequest.class), eq(CAMILA))).thenReturn(tema(10L, EstadoTema.ABIERTO));

        mvc.perform(post("/api/temas").with(Tokens.de(CAMILA, convertidor))
                        .contentType(MediaType.APPLICATION_JSON).content(temaValido()))
                .andExpect(status().isCreated())
                .andExpect(header().string("Location", endsWith("/api/temas/10")))
                .andExpect(jsonPath("$.id").value(10))
                .andExpect(jsonPath("$.autor").value("camila.diaz"));
        verify(temaService).publicar(new TemaCrearRequest(2L, "Torneo de diciembre",
                "Inscripciones abiertas hasta el viernes"), CAMILA);
    }

    @Test
    void publicarConDatosInvalidosDevuelve400ConElDetalle() throws Exception {
        mvc.perform(post("/api/temas").with(Tokens.de(CAMILA, convertidor))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"titulo\":\"  Hola  \",\"contenido\":\"Contenido con largo suficiente\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensaje").value("La solicitud tiene datos inválidos"))
                .andExpect(jsonPath("$.detalles.categoriaId").value("Debe indicar la categoría del tema"))
                .andExpect(jsonPath("$.detalles.titulo").value("El título debe tener entre 5 y 150 caracteres"))
                .andExpect(jsonPath("$.detalles.contenido").doesNotExist());
        verify(temaService, never()).publicar(any(), any());
    }

    @Test
    void publicarConJsonMalFormadoDevuelve400() throws Exception {
        mvc.perform(post("/api/temas").with(Tokens.de(CAMILA, convertidor))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"titulo\": "))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensaje").value("El cuerpo de la solicitud no es un JSON válido"));
    }

    @Test
    void actualizarConEstadoInexistenteIndicaLosValoresPermitidos() throws Exception {
        mvc.perform(put("/api/temas/1").with(Tokens.de(CAMILA, convertidor))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"estado\":\"PERDIDO\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensaje")
                        .value("El campo 'estado' tiene un valor inválido. Valores permitidos: [ABIERTO, CERRADO, BANEADO]"));
    }

    @Test
    void actualizarConCategoriaNoNumericaNombraElCampo() throws Exception {
        mvc.perform(put("/api/temas/1").with(Tokens.de(CAMILA, convertidor))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"categoriaId\":\"abc\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensaje").value("El campo 'categoriaId' tiene un valor inválido"));
    }

    @Test
    void actualizarDevuelveElTemaModificado() throws Exception {
        TemaActualizarRequest req = new TemaActualizarRequest(null, null, null, EstadoTema.CERRADO);
        when(temaService.actualizar(1L, req, MODERADOR)).thenReturn(tema(1L, EstadoTema.CERRADO));

        mvc.perform(put("/api/temas/1").with(Tokens.de(MODERADOR, convertidor))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"estado\":\"CERRADO\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("CERRADO"));
    }

    @Test
    void actualizarTemaAjenoDevuelve403DelServicio() throws Exception {
        when(temaService.actualizar(eq(1L), any(), eq(CAMILA)))
                .thenThrow(ApiException.prohibido("Solo el autor puede modificar el título, el contenido o la categoría del tema"));

        mvc.perform(put("/api/temas/1").with(Tokens.de(CAMILA, convertidor))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"titulo\":\"Titulo nuevo\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error").value("Forbidden"))
                .andExpect(jsonPath("$.mensaje").value("Solo el autor puede modificar el título, el contenido o la categoría del tema"));
    }

    @Test
    void actualizarConTituloCortoDevuelve400() throws Exception {
        mvc.perform(put("/api/temas/1").with(Tokens.de(CAMILA, convertidor))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"titulo\":\"abc\",\"categoriaId\":-1}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detalles.titulo").exists())
                .andExpect(jsonPath("$.detalles.categoriaId").value("El id de la categoría debe ser positivo"));
    }

    @Test
    void eliminarDevuelveUnMensaje() throws Exception {
        mvc.perform(delete("/api/temas/1").with(Tokens.de(CAMILA, convertidor)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mensaje").value("Tema 1 eliminado correctamente"));
        verify(temaService).eliminar(1L, CAMILA);
    }

    @Test
    void eliminarSinTokenDevuelve401() throws Exception {
        mvc.perform(delete("/api/temas/1"))
                .andExpect(status().isUnauthorized());
        verify(temaService, never()).eliminar(anyLong(), any());
    }

    @Test
    void moderadorBaneaUnTema() throws Exception {
        when(temaService.cambiarBaneo(7L, true, MODERADOR)).thenReturn(tema(7L, EstadoTema.BANEADO));

        mvc.perform(put("/api/temas/7/baneo").with(Tokens.de(MODERADOR, convertidor))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"baneado\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(7))
                .andExpect(jsonPath("$.estado").value("BANEADO"))
                .andExpect(jsonPath("$._links.self.href").value(endsWith("/api/temas/7{?sumarVisita}")));
    }

    @Test
    void adminRestauraUnTema() throws Exception {
        when(temaService.cambiarBaneo(7L, false, ADMIN)).thenReturn(tema(7L, EstadoTema.ABIERTO));

        mvc.perform(put("/api/temas/7/baneo").with(Tokens.de(ADMIN, convertidor))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"baneado\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("ABIERTO"));
    }

    @Test
    void usuarioNoPuedeBanearYRecibe403EnJson() throws Exception {
        mvc.perform(put("/api/temas/7/baneo").with(Tokens.de(CAMILA, convertidor))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"baneado\":true}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.status").value(403))
                .andExpect(jsonPath("$.mensaje").value("Su rol no tiene permisos para esta operación"))
                .andExpect(jsonPath("$.ruta").value("/api/temas/7/baneo"));
        verify(temaService, never()).cambiarBaneo(anyLong(), anyBoolean(), any());
    }

    @Test
    void banearSinTokenDevuelve401() throws Exception {
        mvc.perform(put("/api/temas/7/baneo").contentType(MediaType.APPLICATION_JSON).content("{\"baneado\":true}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void banearSinIndicarElValorDevuelve400() throws Exception {
        mvc.perform(put("/api/temas/7/baneo").with(Tokens.de(MODERADOR, convertidor))
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detalles.baneado")
                        .value("Debe indicar si el contenido queda baneado (true) o restaurado (false)"));
    }

    @Test
    void banearUnTemaYaBaneadoDevuelve409() throws Exception {
        when(temaService.cambiarBaneo(7L, true, MODERADOR)).thenThrow(ApiException.conflicto("El tema ya está baneado"));

        mvc.perform(put("/api/temas/7/baneo").with(Tokens.de(MODERADOR, convertidor))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"baneado\":true}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("Conflict"))
                .andExpect(jsonPath("$.mensaje").value("El tema ya está baneado"));
    }

    @Test
    void comentariosDelTemaTraenEnlaces() throws Exception {
        when(comentarioService.listarPorTema(1L, null)).thenReturn(List.of(comentario(5L, 1L)));

        mvc.perform(get("/api/temas/1/comentarios"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$._embedded.comentarios[0].id").value(5))
                .andExpect(jsonPath("$._embedded.comentarios[0]._links.self.href").value(endsWith("/api/comentarios/5")))
                .andExpect(jsonPath("$._embedded.comentarios[0]._links.tema.href").value(endsWith("/api/temas/1{?sumarVisita}")))
                .andExpect(jsonPath("$._links.self.href").value(endsWith("/api/temas/1/comentarios")))
                .andExpect(jsonPath("$._links.tema.href").value(endsWith("/api/temas/1{?sumarVisita}")));
    }

    @Test
    void comentarDevuelve201ConLocation() throws Exception {
        when(comentarioService.comentar(1L, new ComentarioRequest("Me inscribo"), CAMILA)).thenReturn(comentario(20L, 1L));

        mvc.perform(post("/api/temas/1/comentarios").with(Tokens.de(CAMILA, convertidor))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"contenido\":\"  Me inscribo  \"}"))
                .andExpect(status().isCreated())
                .andExpect(header().string("Location", endsWith("/api/comentarios/20")))
                .andExpect(jsonPath("$.temaId").value(1));
    }

    @Test
    void comentarioVacioDevuelve400() throws Exception {
        mvc.perform(post("/api/temas/1/comentarios").with(Tokens.de(CAMILA, convertidor))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"contenido\":\"   \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detalles.contenido").exists());
        verify(comentarioService, never()).comentar(anyLong(), any(), any());
    }

    @Test
    void comentarTemaCerradoDevuelve409() throws Exception {
        when(comentarioService.comentar(eq(1L), any(), eq(CAMILA)))
                .thenThrow(ApiException.conflicto("El tema está cerrado y no admite nuevos comentarios"));

        mvc.perform(post("/api/temas/1/comentarios").with(Tokens.de(CAMILA, convertidor))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"contenido\":\"Hola\"}"))
                .andExpect(status().isConflict());
    }

    @Test
    void metodoNoSoportadoDevuelve405() throws Exception {
        mvc.perform(patch("/api/temas/1").with(Tokens.de(CAMILA, convertidor)))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(jsonPath("$.mensaje").value("Método PATCH no permitido en esta ruta"));
    }

    @Test
    void rutaInexistenteDevuelve404() throws Exception {
        mvc.perform(get("/api/temas/1/otra-cosa"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.mensaje").value("La ruta solicitada no existe"));
    }

    @Test
    void errorInesperadoDevuelve500SinDetallesInternos() throws Exception {
        when(temaService.masVistos(5)).thenThrow(new IllegalStateException("detalle interno"));

        mvc.perform(get("/api/temas/populares"))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.mensaje").value("Ocurrió un error interno en el servidor"));
    }

    private static String temaValido() {
        return "{\"categoriaId\":2,\"titulo\":\"Torneo de diciembre\",\"contenido\":\"Inscripciones abiertas hasta el viernes\"}";
    }

    private static TemaResponse tema(Long id, EstadoTema estado) {
        return new TemaResponse(id, 2L, "Videojuegos", 3L, "camila.diaz", "Torneo de diciembre",
                "Inscripciones abiertas hasta el viernes", estado, 4L, 1L, FECHA, null);
    }

    private static ComentarioResponse comentario(Long id, Long temaId) {
        return new ComentarioResponse(id, temaId, 3L, "camila.diaz", "Me inscribo", false, FECHA, null);
    }
}
