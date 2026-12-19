package cl.agora.moderacion.security;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;

class JsonSecurityHandlersTest {

    private final ObjectMapper mapper = new ObjectMapper().registerModule(new JavaTimeModule());
    private final JsonSecurityHandlers handlers = new JsonSecurityHandlers(mapper);

    @Test
    void sinSesionResponde401EnJson() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/sanciones");
        MockHttpServletResponse response = new MockHttpServletResponse();

        handlers.commence(request, response, new BadCredentialsException("token vencido"));

        JsonNode body = mapper.readTree(response.getContentAsString());
        assertThat(response.getStatus()).isEqualTo(401);
        assertThat(response.getContentType()).startsWith("application/json");
        assertThat(body.path("error").asText()).isEqualTo("Unauthorized");
        assertThat(body.path("mensaje").asText()).startsWith("Debe iniciar sesión");
        assertThat(body.path("ruta").asText()).isEqualTo("/api/sanciones");
        assertThat(body.has("detalles")).isFalse();
    }

    @Test
    void sinPermisosResponde403EnJson() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("DELETE", "/api/sanciones/1");
        MockHttpServletResponse response = new MockHttpServletResponse();

        handlers.handle(request, response, new AccessDeniedException("rol insuficiente"));

        JsonNode body = mapper.readTree(response.getContentAsString());
        assertThat(response.getStatus()).isEqualTo(403);
        assertThat(response.getCharacterEncoding()).isEqualTo("UTF-8");
        assertThat(body.path("status").asInt()).isEqualTo(403);
        assertThat(body.path("mensaje").asText()).isEqualTo("Su rol no tiene permisos para esta operación");
    }
}
