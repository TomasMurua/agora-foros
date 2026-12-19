package cl.agora.moderacion.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class ForoClientConfigTest {

    @Test
    void elClienteUsaLaUrlBaseDeMsForo() {
        RestClient.Builder builder = RestClient.builder();
        RestClient cliente = new ForoClientConfig().foroRestClient(builder, "http://ms-foro:8082", 2000);
        assertThat(cliente).isNotNull();

        MockRestServiceServer servidor = MockRestServiceServer.bindTo(builder).build();
        servidor.expect(requestTo("http://ms-foro:8082/api/temas/1"))
                .andRespond(withSuccess("{\"id\":1}", MediaType.APPLICATION_JSON));

        String cuerpo = builder.build().get().uri("/api/temas/1").retrieve().body(String.class);

        assertThat(cuerpo).contains("\"id\":1");
        servidor.verify();
    }
}
