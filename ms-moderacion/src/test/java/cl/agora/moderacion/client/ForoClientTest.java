package cl.agora.moderacion.client;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withException;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import cl.agora.moderacion.exception.ApiException;
import cl.agora.moderacion.model.TipoContenido;
import java.net.SocketTimeoutException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class ForoClientTest {

    private MockRestServiceServer servidor;
    private ForoClient foroClient;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder().baseUrl("http://ms-foro:8082");
        servidor = MockRestServiceServer.bindTo(builder).build();
        foroClient = new ForoClient(builder.build());
    }

    @Test
    void banearUnTemaReenviaElTokenYLeeLaRespuesta() {
        servidor.expect(requestTo("http://ms-foro:8082/api/temas/7/baneo"))
                .andExpect(method(HttpMethod.PUT))
                .andExpect(header("Authorization", "Bearer abc"))
                .andExpect(content().json("{\"baneado\":true}"))
                .andRespond(withSuccess("{\"id\":7,\"autor\":\"matias.soto\",\"titulo\":\"Vendo cuentas\",\"estado\":\"BANEADO\"}",
                        MediaType.APPLICATION_JSON));

        ContenidoForo c = foroClient.cambiarBaneo(TipoContenido.TEMA, 7L, true, "Bearer abc");

        assertThat(c.baneado()).isTrue();
        assertThat(c.autor()).isEqualTo("matias.soto");
        servidor.verify();
    }

    @Test
    void un404DeMsForoSeTraduceA404() {
        servidor.expect(requestTo("http://ms-foro:8082/api/comentarios/99/baneo"))
                .andRespond(withStatus(HttpStatus.NOT_FOUND));

        assertThatThrownBy(() -> foroClient.cambiarBaneo(TipoContenido.COMENTARIO, 99L, true, "Bearer abc"))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void un409DeMsForoMantieneSuMensaje() {
        servidor.expect(requestTo("http://ms-foro:8082/api/temas/7/baneo"))
                .andRespond(withStatus(HttpStatus.CONFLICT).contentType(MediaType.APPLICATION_JSON)
                        .body("{\"status\":409,\"mensaje\":\"El tema ya está baneado\"}"));

        assertThatThrownBy(() -> foroClient.cambiarBaneo(TipoContenido.TEMA, 7L, true, "Bearer abc"))
                .isInstanceOf(ApiException.class)
                .hasMessage("El tema ya está baneado");
    }

    @Test
    void obtenerUnTemaNoSumaVisitaYRecortaElTitulo() {
        String titulo = "a".repeat(90);
        servidor.expect(requestTo("http://ms-foro:8082/api/temas/2?sumarVisita=false"))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header("Authorization", "Bearer abc"))
                .andRespond(withSuccess("{\"id\":2,\"autor\":\"camila.diaz\",\"titulo\":\"" + titulo
                        + "\",\"estado\":\"ABIERTO\"}", MediaType.APPLICATION_JSON));

        ContenidoForo c = foroClient.obtener(TipoContenido.TEMA, 2L, "Bearer abc");

        assertThat(c.id()).isEqualTo(2L);
        assertThat(c.baneado()).isFalse();
        assertThat(c.resumen()).hasSize(80).endsWith("...");
        assertThat(c.descripcion()).isEqualTo("Tema 2 de camila.diaz (visible)");
        servidor.verify();
    }

    @Test
    void obtenerUnComentarioLeeSuContenidoYSuBaneo() {
        servidor.expect(requestTo("http://ms-foro:8082/api/comentarios/4"))
                .andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess("{\"id\":4,\"autor\":\"matias.soto\",\"contenido\":\"Me sumo\",\"baneado\":true}",
                        MediaType.APPLICATION_JSON));

        ContenidoForo c = foroClient.obtener(TipoContenido.COMENTARIO, 4L, "Bearer abc");

        assertThat(c.resumen()).isEqualTo("Me sumo");
        assertThat(c.baneado()).isTrue();
        assertThat(c.descripcion()).isEqualTo("Comentario 4 de matias.soto (baneado)");
        servidor.verify();
    }

    @Test
    void unaRespuestaSinCuerpoDevuelve502() {
        servidor.expect(requestTo("http://ms-foro:8082/api/comentarios/4/baneo")).andRespond(withSuccess());

        assertThatThrownBy(() -> foroClient.cambiarBaneo(TipoContenido.COMENTARIO, 4L, false, "Bearer abc"))
                .isInstanceOf(ApiException.class)
                .hasMessage("ms-foro respondió sin contenido")
                .extracting("status").isEqualTo(HttpStatus.BAD_GATEWAY);
    }

    @Test
    void siMsForoNoRespondeDevuelve503() {
        servidor.expect(requestTo("http://ms-foro:8082/api/temas/7?sumarVisita=false"))
                .andRespond(withException(new SocketTimeoutException("Read timed out")));

        assertThatThrownBy(() -> foroClient.obtener(TipoContenido.TEMA, 7L, "Bearer abc"))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
    }

    @Test
    void un401o403DeMsForoSeTraduceA403() {
        servidor.expect(requestTo("http://ms-foro:8082/api/temas/7/baneo")).andRespond(withStatus(HttpStatus.UNAUTHORIZED));
        servidor.expect(requestTo("http://ms-foro:8082/api/comentarios/4/baneo")).andRespond(withStatus(HttpStatus.FORBIDDEN));

        assertThatThrownBy(() -> foroClient.cambiarBaneo(TipoContenido.TEMA, 7L, true, "Bearer abc"))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.FORBIDDEN);
        assertThatThrownBy(() -> foroClient.cambiarBaneo(TipoContenido.COMENTARIO, 4L, true, "Bearer abc"))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.FORBIDDEN);
    }

    @Test
    void unErrorInternoDeMsForoSeTraduceA502() {
        servidor.expect(requestTo("http://ms-foro:8082/api/comentarios/4/baneo"))
                .andRespond(withStatus(HttpStatus.INTERNAL_SERVER_ERROR).body("fallo"));

        assertThatThrownBy(() -> foroClient.cambiarBaneo(TipoContenido.COMENTARIO, 4L, true, "Bearer abc"))
                .isInstanceOf(ApiException.class)
                .hasMessage("El servicio del foro respondió con un error")
                .extracting("status").isEqualTo(HttpStatus.BAD_GATEWAY);
    }

    @Test
    void un409SinMensajeLegibleUsaElTextoPorDefecto() {
        servidor.expect(requestTo("http://ms-foro:8082/api/temas/7/baneo"))
                .andRespond(withStatus(HttpStatus.CONFLICT).contentType(MediaType.TEXT_PLAIN).body("conflicto"));
        servidor.expect(requestTo("http://ms-foro:8082/api/temas/7/baneo"))
                .andRespond(withStatus(HttpStatus.CONFLICT).contentType(MediaType.APPLICATION_JSON).body("{\"status\":409}"));

        assertThatThrownBy(() -> foroClient.cambiarBaneo(TipoContenido.TEMA, 7L, true, "Bearer abc"))
                .isInstanceOf(ApiException.class)
                .hasMessage("ms-foro rechazó la operación");
        assertThatThrownBy(() -> foroClient.cambiarBaneo(TipoContenido.TEMA, 7L, true, "Bearer abc"))
                .isInstanceOf(ApiException.class)
                .hasMessage("ms-foro rechazó la operación");
    }
}
