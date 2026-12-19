package cl.agora.foro.exception;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.exc.InvalidFormatException;
import java.sql.SQLException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DataRetrievalFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.mock.http.MockHttpInputMessage;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.access.AccessDeniedException;

class GlobalExceptionHandlerTest {

    private final GlobalExceptionHandler handler = new GlobalExceptionHandler();
    private MockHttpServletRequest req;

    @BeforeEach
    void setUp() {
        req = new MockHttpServletRequest("POST", "/api/temas");
    }

    @Test
    void textoDemasiadoLargoEnOracleDevuelve400() {
        DataRetrievalFailureException ex = new DataRetrievalFailureException("no se pudo guardar",
                new SQLException("ORA-12899: el valor es demasiado grande para la columna \"TITULO\""));

        ResponseEntity<ErrorResponse> r = handler.manejarBaseDeDatos(ex, req);

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(r.getBody().mensaje()).isEqualTo("Uno de los textos es demasiado largo para guardarse");
        assertThat(r.getBody().ruta()).isEqualTo("/api/temas");
    }

    @Test
    void otroErrorDeBaseDeDatosDevuelve500() {
        ResponseEntity<ErrorResponse> r = handler.manejarBaseDeDatos(
                new DataRetrievalFailureException("conexion rechazada"), req);

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
        assertThat(r.getBody().mensaje()).isEqualTo("Ocurrió un error al acceder a la base de datos");
    }

    @Test
    void violacionDeIntegridadDevuelve409() {
        DataIntegrityViolationException ex = new DataIntegrityViolationException("duplicado",
                new SQLException("ORA-00001: restricción única violada"));

        ResponseEntity<ErrorResponse> r = handler.manejarIntegridad(ex, req);

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(r.getBody().error()).isEqualTo("Conflict");
    }

    @Test
    void valorInvalidoSinRutaDevuelveElMensajeGeneral() {
        InvalidFormatException causa = InvalidFormatException.from(null, "valor invalido", "x", Long.class);

        ResponseEntity<ErrorResponse> r = handler.manejarJsonInvalido(noLegible(causa), req);

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(r.getBody().mensaje()).isEqualTo("El cuerpo de la solicitud no es un JSON válido");
    }

    @Test
    void valorInvalidoSinTipoConocidoNombraSoloElCampo() {
        InvalidFormatException causa = InvalidFormatException.from(null, "valor invalido", "x", null);
        causa.prependPath(new Object(), "vistas");

        ResponseEntity<ErrorResponse> r = handler.manejarJsonInvalido(noLegible(causa), req);

        assertThat(r.getBody().mensaje()).isEqualTo("El campo 'vistas' tiene un valor inválido");
    }

    @Test
    void accesoDenegadoDentroDelControladorDevuelve403() {
        ResponseEntity<ErrorResponse> r = handler.manejarAcceso(new AccessDeniedException("denegado"), req);

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(r.getBody().mensaje()).isEqualTo("No tiene permisos para realizar esta operación");
        assertThat(r.getBody().detalles()).isNull();
    }

    @Test
    void errorNoControladoDevuelve500() {
        ResponseEntity<ErrorResponse> r = handler.manejarGeneral(new NullPointerException(), req);

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
        assertThat(r.getBody().status()).isEqualTo(500);
    }

    @Test
    void cadaFabricaDeApiExceptionUsaSuCodigo() {
        assertThat(ApiException.noEncontrado("a").getStatus()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(ApiException.solicitudInvalida("b").getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(ApiException.conflicto("c").getStatus()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(ApiException.prohibido("d").getStatus()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(ApiException.noAutorizado("e").getStatus()).isEqualTo(HttpStatus.UNAUTHORIZED);

        ResponseEntity<ErrorResponse> r = handler.manejarApi(ApiException.noAutorizado("Sesión vencida"), req);
        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(r.getBody().mensaje()).isEqualTo("Sesión vencida");
    }

    private static HttpMessageNotReadableException noLegible(Throwable causa) {
        return new HttpMessageNotReadableException("JSON invalido", causa, new MockHttpInputMessage(new byte[0]));
    }
}
