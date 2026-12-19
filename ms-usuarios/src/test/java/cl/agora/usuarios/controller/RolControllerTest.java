package cl.agora.usuarios.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import cl.agora.usuarios.dto.RolRequest;
import cl.agora.usuarios.dto.RolResponse;
import cl.agora.usuarios.exception.ApiException;
import cl.agora.usuarios.hateoas.RolModelAssembler;
import cl.agora.usuarios.security.JsonSecurityHandlers;
import cl.agora.usuarios.security.JwtConfig;
import cl.agora.usuarios.security.SecurityConfig;
import cl.agora.usuarios.service.RolService;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(RolController.class)
@Import({SecurityConfig.class, JwtConfig.class, JsonSecurityHandlers.class, RolModelAssembler.class})
class RolControllerTest {

    @Autowired
    private MockMvc mvc;
    @Autowired
    private JwtAuthenticationConverter conversor;

    @MockitoBean
    private RolService rolService;

    @Test
    void laListaDeRolesEsPublica() throws Exception {
        when(rolService.listar()).thenReturn(List.of(
                new RolResponse(1L, "ADMIN", "Administra el sistema"),
                new RolResponse(3L, "USUARIO", "Participa en los foros")));

        mvc.perform(get("/api/roles"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$._embedded.roles.length()").value(2))
                .andExpect(jsonPath("$._embedded.roles[1].nombre").value("USUARIO"))
                .andExpect(jsonPath("$._embedded.roles[1]._links.self.href").value("http://localhost/api/roles/3"))
                .andExpect(jsonPath("$._links.self.href").value("http://localhost/api/roles"));
    }

    @Test
    void obtenerUnRolEsPublicoYTraeSusEnlaces() throws Exception {
        when(rolService.obtener(2L)).thenReturn(new RolResponse(2L, "MODERADOR", "Modera los foros"));

        mvc.perform(get("/api/roles/2"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nombre").value("MODERADOR"))
                .andExpect(jsonPath("$._links.self.href").value("http://localhost/api/roles/2"))
                .andExpect(jsonPath("$._links.roles.href").value("http://localhost/api/roles"));
    }

    @Test
    void obtenerUnRolInexistenteDevuelve404() throws Exception {
        when(rolService.obtener(9L)).thenThrow(ApiException.noEncontrado("No existe el rol con id 9"));

        mvc.perform(get("/api/roles/9"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.mensaje").value("No existe el rol con id 9"))
                .andExpect(jsonPath("$.ruta").value("/api/roles/9"));
    }

    @Test
    void unAdminCreaUnRolYRecibe201ConLocation() throws Exception {
        when(rolService.crear(any(RolRequest.class))).thenReturn(new RolResponse(4L, "EDITOR", "Edita temas"));

        mvc.perform(post("/api/roles").with(sesion(1L, "admin", "ADMIN")).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\" editor \",\"descripcion\":\"Edita temas\"}"))
                .andExpect(status().isCreated())
                .andExpect(header().string(HttpHeaders.LOCATION, "http://localhost/api/roles/4"))
                .andExpect(jsonPath("$.id").value(4));
        verify(rolService).crear(argThat(r -> "editor".equals(r.nombre())));
    }

    @Test
    void crearUnRolSinTokenDevuelve401() throws Exception {
        mvc.perform(post("/api/roles").contentType(MediaType.APPLICATION_JSON).content("{\"nombre\":\"EDITOR\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value(401));
        verifyNoInteractions(rolService);
    }

    @Test
    void unModeradorNoPuedeCrearRoles() throws Exception {
        mvc.perform(post("/api/roles").with(sesion(2L, "moderador", "MODERADOR")).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"EDITOR\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.mensaje").value("Su rol no tiene permisos para esta operación"));
        verifyNoInteractions(rolService);
    }

    @Test
    void unNombreDeRolConEspaciosODigitosDevuelve400() throws Exception {
        mvc.perform(post("/api/roles").with(sesion(1L, "admin", "ADMIN")).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"rol nuevo 2\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detalles.nombre").value("El nombre del rol solo admite letras y guion bajo"));
        verifyNoInteractions(rolService);
    }

    @Test
    void crearUnRolRepetidoDevuelve409() throws Exception {
        when(rolService.crear(any(RolRequest.class))).thenThrow(ApiException.conflicto("Ya existe un rol con el nombre ADMIN"));

        mvc.perform(post("/api/roles").with(sesion(1L, "admin", "ADMIN")).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"admin\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.mensaje").value("Ya existe un rol con el nombre ADMIN"));
    }

    @Test
    void unAdminActualizaUnRol() throws Exception {
        when(rolService.actualizar(eq(4L), any(RolRequest.class))).thenReturn(new RolResponse(4L, "REVISOR", "Revisa"));

        mvc.perform(put("/api/roles/4").with(sesion(1L, "admin", "ADMIN")).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"REVISOR\",\"descripcion\":\"Revisa\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nombre").value("REVISOR"));
    }

    @Test
    void unUsuarioNoPuedeActualizarRoles() throws Exception {
        mvc.perform(put("/api/roles/4").with(sesion(3L, "camila.diaz", "USUARIO")).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"REVISOR\"}"))
                .andExpect(status().isForbidden());
        verifyNoInteractions(rolService);
    }

    @Test
    void unAdminEliminaUnRol() throws Exception {
        mvc.perform(delete("/api/roles/4").with(sesion(1L, "admin", "ADMIN")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mensaje").value("Rol 4 eliminado correctamente"));
        verify(rolService).eliminar(4L);
    }

    @Test
    void eliminarUnRolBaseDevuelve409() throws Exception {
        doThrow(ApiException.conflicto("El rol ADMIN es parte del sistema y no se puede eliminar"))
                .when(rolService).eliminar(1L);

        mvc.perform(delete("/api/roles/1").with(sesion(1L, "admin", "ADMIN")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.mensaje").value("El rol ADMIN es parte del sistema y no se puede eliminar"));
    }

    private JwtRequestPostProcessor sesion(Long uid, String usuario, String rol) {
        return jwt().jwt(j -> j.subject(usuario).claim("uid", uid).claim("rol", rol))
                .authorities(j -> conversor.convert(j).getAuthorities());
    }
}
