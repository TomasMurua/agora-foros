package cl.agora.foro.controller;

import static cl.agora.foro.controller.Tokens.ADMIN;
import static cl.agora.foro.controller.Tokens.CAMILA;
import static cl.agora.foro.controller.Tokens.MODERADOR;
import static org.hamcrest.Matchers.endsWith;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import cl.agora.foro.dto.ComentarioRequest;
import cl.agora.foro.dto.ComentarioResponse;
import cl.agora.foro.exception.ApiException;
import cl.agora.foro.hateoas.ComentarioModelAssembler;
import cl.agora.foro.security.JsonSecurityHandlers;
import cl.agora.foro.security.JwtConfig;
import cl.agora.foro.security.SecurityConfig;
import cl.agora.foro.service.ComentarioService;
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

@WebMvcTest(ComentarioController.class)
@Import({SecurityConfig.class, JwtConfig.class, JsonSecurityHandlers.class, ComentarioModelAssembler.class})
class ComentarioControllerTest {

    private static final LocalDateTime FECHA = LocalDateTime.of(2026, 12, 3, 18, 15);

    @Autowired
    private MockMvc mvc;
    @Autowired
    private JwtAuthenticationConverter convertidor;

    @MockitoBean
    private ComentarioService comentarioService;

    @Test
    void listarSinTokenEsPublico() throws Exception {
        when(comentarioService.listar(null, null, null)).thenReturn(List.of(comentario(5L, false)));

        mvc.perform(get("/api/comentarios"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$._embedded.comentarios[0].id").value(5))
                .andExpect(jsonPath("$._links.self.href").value(endsWith("/api/comentarios{?usuarioId,baneado}")));
    }

    @Test
    void colaDeModeracionConFiltros() throws Exception {
        when(comentarioService.listar(4L, true, MODERADOR)).thenReturn(List.of(comentario(6L, true)));

        mvc.perform(get("/api/comentarios").with(Tokens.de(MODERADOR, convertidor))
                        .param("usuarioId", "4").param("baneado", "true"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$._embedded.comentarios[0].baneado").value(true))
                .andExpect(jsonPath("$._links.self.href").value(endsWith("/api/comentarios?usuarioId=4&baneado=true")));
    }

    @Test
    void filtroDeUsuarioNoNumericoDevuelve400() throws Exception {
        mvc.perform(get("/api/comentarios").param("usuarioId", "camila"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensaje").value("El parámetro 'usuarioId' tiene un valor inválido"));
    }

    @Test
    void obtenerTraeEnlaceAlTema() throws Exception {
        when(comentarioService.obtener(5L, CAMILA)).thenReturn(comentario(5L, false));

        mvc.perform(get("/api/comentarios/5").with(Tokens.de(CAMILA, convertidor)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.contenido").value("Me inscribo"))
                .andExpect(jsonPath("$._links.self.href").value(endsWith("/api/comentarios/5")))
                .andExpect(jsonPath("$._links.tema.href").value(endsWith("/api/temas/1{?sumarVisita}")));
    }

    @Test
    void obtenerComentarioBaneadoSinModerarDevuelve404() throws Exception {
        when(comentarioService.obtener(6L, null)).thenThrow(ApiException.noEncontrado("No existe el comentario con id 6"));

        mvc.perform(get("/api/comentarios/6"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.mensaje").value("No existe el comentario con id 6"));
    }

    @Test
    void moderadorBaneaUnComentario() throws Exception {
        when(comentarioService.cambiarBaneo(5L, true, MODERADOR)).thenReturn(comentario(5L, true));

        mvc.perform(put("/api/comentarios/5/baneo").with(Tokens.de(MODERADOR, convertidor))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"baneado\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.baneado").value(true))
                .andExpect(jsonPath("$._links.self.href").value(endsWith("/api/comentarios/5")));
    }

    @Test
    void adminRestauraUnComentario() throws Exception {
        when(comentarioService.cambiarBaneo(5L, false, ADMIN)).thenReturn(comentario(5L, false));

        mvc.perform(put("/api/comentarios/5/baneo").with(Tokens.de(ADMIN, convertidor))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"baneado\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.baneado").value(false));
    }

    @Test
    void usuarioNoPuedeBanearComentarios() throws Exception {
        mvc.perform(put("/api/comentarios/5/baneo").with(Tokens.de(CAMILA, convertidor))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"baneado\":true}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error").value("Forbidden"))
                .andExpect(jsonPath("$.mensaje").value("Su rol no tiene permisos para esta operación"));
        verify(comentarioService, never()).cambiarBaneo(anyLong(), anyBoolean(), any());
    }

    @Test
    void banearComentarioSinTokenDevuelve401() throws Exception {
        mvc.perform(put("/api/comentarios/5/baneo").contentType(MediaType.APPLICATION_JSON).content("{\"baneado\":true}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.mensaje").value("Debe iniciar sesión: falta el token o no es válido"));
    }

    @Test
    void banearConValorNuloDevuelve400() throws Exception {
        mvc.perform(put("/api/comentarios/5/baneo").with(Tokens.de(MODERADOR, convertidor))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"baneado\":null}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detalles.baneado").exists());
    }

    @Test
    void banearComentarioYaBaneadoDevuelve409() throws Exception {
        when(comentarioService.cambiarBaneo(5L, true, MODERADOR))
                .thenThrow(ApiException.conflicto("El comentario ya está baneado"));

        mvc.perform(put("/api/comentarios/5/baneo").with(Tokens.de(MODERADOR, convertidor))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"baneado\":true}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.mensaje").value("El comentario ya está baneado"));
    }

    @Test
    void elAutorEditaSuComentario() throws Exception {
        when(comentarioService.actualizar(5L, new ComentarioRequest("Texto corregido"), CAMILA))
                .thenReturn(comentario(5L, false));

        mvc.perform(put("/api/comentarios/5").with(Tokens.de(CAMILA, convertidor))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"contenido\":\" Texto corregido \"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(5));
    }

    @Test
    void editarComentarioAjenoDevuelve403() throws Exception {
        when(comentarioService.actualizar(eq(5L), any(), eq(MODERADOR)))
                .thenThrow(ApiException.prohibido("Solo el autor puede editar el comentario"));

        mvc.perform(put("/api/comentarios/5").with(Tokens.de(MODERADOR, convertidor))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"contenido\":\"Otro texto\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.mensaje").value("Solo el autor puede editar el comentario"));
    }

    @Test
    void editarConTextoMuyLargoDevuelve400() throws Exception {
        String largo = "a".repeat(2001);
        mvc.perform(put("/api/comentarios/5").with(Tokens.de(CAMILA, convertidor))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"contenido\":\"" + largo + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detalles.contenido").value("El comentario debe tener entre 2 y 2000 caracteres"));
    }

    @Test
    void eliminarDevuelveUnMensaje() throws Exception {
        mvc.perform(delete("/api/comentarios/5").with(Tokens.de(MODERADOR, convertidor)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mensaje").value("Comentario 5 eliminado correctamente"));
        verify(comentarioService).eliminar(5L, MODERADOR);
    }

    @Test
    void eliminarComentarioAjenoDevuelve403() throws Exception {
        doThrow(ApiException.prohibido("Solo el autor, un moderador o un administrador pueden eliminar el comentario"))
                .when(comentarioService).eliminar(5L, CAMILA);

        mvc.perform(delete("/api/comentarios/5").with(Tokens.de(CAMILA, convertidor)))
                .andExpect(status().isForbidden());
    }

    @Test
    void eliminarSinTokenDevuelve401() throws Exception {
        mvc.perform(delete("/api/comentarios/5"))
                .andExpect(status().isUnauthorized());
        verify(comentarioService, never()).eliminar(anyLong(), any());
    }

    private static ComentarioResponse comentario(Long id, boolean baneado) {
        return new ComentarioResponse(id, 1L, 3L, "camila.diaz", "Me inscribo", baneado, FECHA, null);
    }
}
