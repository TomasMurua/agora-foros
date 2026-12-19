package cl.agora.foro.controller;

import static cl.agora.foro.controller.Tokens.ADMIN;
import static cl.agora.foro.controller.Tokens.CAMILA;
import static cl.agora.foro.controller.Tokens.MODERADOR;
import static org.hamcrest.Matchers.endsWith;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import cl.agora.foro.dto.CategoriaRequest;
import cl.agora.foro.dto.CategoriaResponse;
import cl.agora.foro.dto.TemaResponse;
import cl.agora.foro.exception.ApiException;
import cl.agora.foro.hateoas.CategoriaModelAssembler;
import cl.agora.foro.hateoas.TemaModelAssembler;
import cl.agora.foro.model.EstadoTema;
import cl.agora.foro.security.JsonSecurityHandlers;
import cl.agora.foro.security.JwtConfig;
import cl.agora.foro.security.SecurityConfig;
import cl.agora.foro.service.CategoriaService;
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

@WebMvcTest(CategoriaController.class)
@Import({SecurityConfig.class, JwtConfig.class, JsonSecurityHandlers.class,
        CategoriaModelAssembler.class, TemaModelAssembler.class})
class CategoriaControllerTest {

    private static final LocalDateTime FECHA = LocalDateTime.of(2026, 11, 2, 9, 0);

    @Autowired
    private MockMvc mvc;
    @Autowired
    private JwtAuthenticationConverter convertidor;

    @MockitoBean
    private CategoriaService categoriaService;
    @MockitoBean
    private TemaService temaService;

    @Test
    void listarEsPublico() throws Exception {
        when(categoriaService.listar()).thenReturn(List.of(categoria(1L, "Videojuegos"), categoria(2L, "Hardware")));

        mvc.perform(get("/api/categorias"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$._embedded.categorias.length()").value(2))
                .andExpect(jsonPath("$._embedded.categorias[1].nombre").value("Hardware"))
                .andExpect(jsonPath("$._links.self.href").value(endsWith("/api/categorias")));
    }

    @Test
    void obtenerTraeLosEnlacesDeLaCategoria() throws Exception {
        when(categoriaService.obtener(1L)).thenReturn(categoria(1L, "Videojuegos"));

        mvc.perform(get("/api/categorias/1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.cantidadTemas").value(3))
                .andExpect(jsonPath("$._links.self.href").value(endsWith("/api/categorias/1")))
                .andExpect(jsonPath("$._links.temas.href").value(endsWith("/api/categorias/1/temas")))
                .andExpect(jsonPath("$._links.categorias.href").value(endsWith("/api/categorias")));
    }

    @Test
    void obtenerCategoriaInexistenteDevuelve404() throws Exception {
        when(categoriaService.obtener(99L)).thenThrow(ApiException.noEncontrado("No existe la categoría con id 99"));

        mvc.perform(get("/api/categorias/99"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.mensaje").value("No existe la categoría con id 99"));
    }

    @Test
    void temasDeLaCategoriaUsanElUsuarioDelToken() throws Exception {
        when(temaService.listarPorCategoria(1L, CAMILA)).thenReturn(List.of(tema(4L)));

        mvc.perform(get("/api/categorias/1/temas").with(Tokens.de(CAMILA, convertidor)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$._embedded.temas[0].id").value(4))
                .andExpect(jsonPath("$._links.self.href").value(endsWith("/api/categorias/1/temas")))
                .andExpect(jsonPath("$._links.categoria.href").value(endsWith("/api/categorias/1")));
    }

    @Test
    void adminCreaUnaCategoria() throws Exception {
        when(categoriaService.crear(new CategoriaRequest("Retro", "Consolas antiguas"))).thenReturn(categoria(6L, "Retro"));

        mvc.perform(post("/api/categorias").with(Tokens.de(ADMIN, convertidor))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"  Retro \",\"descripcion\":\"Consolas antiguas\"}"))
                .andExpect(status().isCreated())
                .andExpect(header().string("Location", endsWith("/api/categorias/6")))
                .andExpect(jsonPath("$.nombre").value("Retro"));
    }

    @Test
    void usuarioYModeradorNoPuedenCrearCategorias() throws Exception {
        for (var usuario : List.of(CAMILA, MODERADOR)) {
            mvc.perform(post("/api/categorias").with(Tokens.de(usuario, convertidor))
                            .contentType(MediaType.APPLICATION_JSON).content("{\"nombre\":\"Retro\"}"))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.mensaje").value("Su rol no tiene permisos para esta operación"));
        }
        verify(categoriaService, never()).crear(any());
    }

    @Test
    void crearSinTokenDevuelve401() throws Exception {
        mvc.perform(post("/api/categorias").contentType(MediaType.APPLICATION_JSON).content("{\"nombre\":\"Retro\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.ruta").value("/api/categorias"));
    }

    @Test
    void crearConNombreCortoDevuelve400() throws Exception {
        mvc.perform(post("/api/categorias").with(Tokens.de(ADMIN, convertidor))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"nombre\":\"ab\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detalles.nombre").value("El nombre debe tener entre 3 y 60 caracteres"));
    }

    @Test
    void crearConNombreRepetidoDevuelve409() throws Exception {
        when(categoriaService.crear(any())).thenThrow(ApiException.conflicto("Ya existe una categoría con el nombre Hardware"));

        mvc.perform(post("/api/categorias").with(Tokens.de(ADMIN, convertidor))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"nombre\":\"Hardware\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.mensaje").value("Ya existe una categoría con el nombre Hardware"));
    }

    @Test
    void adminActualizaUnaCategoria() throws Exception {
        when(categoriaService.actualizar(eq(1L), any())).thenReturn(categoria(1L, "Juegos"));

        mvc.perform(put("/api/categorias/1").with(Tokens.de(ADMIN, convertidor))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"nombre\":\"Juegos\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nombre").value("Juegos"));
        verify(categoriaService).actualizar(1L, new CategoriaRequest("Juegos", null));
    }

    @Test
    void adminEliminaUnaCategoria() throws Exception {
        mvc.perform(delete("/api/categorias/3").with(Tokens.de(ADMIN, convertidor)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mensaje").value("Categoría 3 eliminada correctamente"));
        verify(categoriaService).eliminar(3L);
    }

    @Test
    void eliminarCategoriaConTemasDevuelve409() throws Exception {
        doThrow(ApiException.conflicto("No se puede eliminar la categoría: tiene 3 temas publicados"))
                .when(categoriaService).eliminar(1L);

        mvc.perform(delete("/api/categorias/1").with(Tokens.de(ADMIN, convertidor)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.mensaje").value("No se puede eliminar la categoría: tiene 3 temas publicados"));
    }

    @Test
    void moderadorNoPuedeEliminarCategorias() throws Exception {
        mvc.perform(delete("/api/categorias/1").with(Tokens.de(MODERADOR, convertidor)))
                .andExpect(status().isForbidden());
        verify(categoriaService, never()).eliminar(anyLong());
    }

    private static CategoriaResponse categoria(Long id, String nombre) {
        return new CategoriaResponse(id, nombre, "Descripcion de " + nombre, 3L, FECHA);
    }

    private static TemaResponse tema(Long id) {
        return new TemaResponse(id, 1L, "Videojuegos", 3L, "camila.diaz", "Tema " + id,
                "Contenido del tema de prueba", EstadoTema.ABIERTO, 0L, 0L, FECHA, null);
    }
}
