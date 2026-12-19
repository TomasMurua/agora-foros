package cl.agora.moderacion.exception;

import static org.assertj.core.api.Assertions.assertThat;

import cl.agora.moderacion.model.Gravedad;
import com.fasterxml.jackson.databind.exc.InvalidFormatException;
import java.sql.SQLException;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DataRetrievalFailureException;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.mock.http.MockHttpInputMessage;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

class GlobalExceptionHandlerTest {

    private final GlobalExceptionHandler handler = new GlobalExceptionHandler();
    private final MockHttpServletRequest req = new MockHttpServletRequest("POST", "/api/normas");

    @Test
    void unaApiExceptionRespondeConSuPropioCodigo() {
        ResponseEntity<ErrorResponse> r = handler.manejarApi(ApiException.noAutorizado("Sesión vencida"), req);

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(r.getBody().mensaje()).isEqualTo("Sesión vencida");
        assertThat(r.getBody().ruta()).isEqualTo("/api/normas");
        assertThat(r.getBody().timestamp()).isNotNull();
    }

    @Test
    void unEnumInvalidoIndicaLosValoresPermitidos() {
        ResponseEntity<ErrorResponse> r = handler.manejarJsonInvalido(noLegible(formato(Gravedad.class, "gravedad")), req);

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(r.getBody().mensaje())
                .isEqualTo("El campo 'gravedad' tiene un valor inválido. Valores permitidos: [BAJA, MEDIA, ALTA]");
    }

    @Test
    void unNumeroInvalidoIndicaSoloElCampo() {
        ResponseEntity<ErrorResponse> r = handler.manejarJsonInvalido(noLegible(formato(Long.class, "contenidoId")), req);

        assertThat(r.getBody().mensaje()).isEqualTo("El campo 'contenidoId' tiene un valor inválido");
    }

    @Test
    void unFormatoInvalidoSinTipoIndicaSoloElCampo() {
        ResponseEntity<ErrorResponse> r = handler.manejarJsonInvalido(noLegible(formato(null, "normaId")), req);

        assertThat(r.getBody().mensaje()).isEqualTo("El campo 'normaId' tiene un valor inválido");
    }

    @Test
    void unFormatoInvalidoSinRutaEsUnJsonInvalido() {
        InvalidFormatException sinRuta = new InvalidFormatException(null, "valor inválido", "x", Long.class);

        ResponseEntity<ErrorResponse> r = handler.manejarJsonInvalido(noLegible(sinRuta), req);

        assertThat(r.getBody().mensaje()).isEqualTo("El cuerpo de la solicitud no es un JSON válido");
    }

    @Test
    void unJsonMalFormadoResponde400() {
        ResponseEntity<ErrorResponse> r = handler.manejarJsonInvalido(noLegible(new IllegalArgumentException("x")), req);

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(r.getBody().mensaje()).isEqualTo("El cuerpo de la solicitud no es un JSON válido");
    }

    @Test
    void unTextoDemasiadoLargoEnOracleResponde400() {
        DataRetrievalFailureException ex = new DataRetrievalFailureException("insert",
                new SQLException("ORA-12899: el valor es demasiado grande para la columna MOTIVO"));

        ResponseEntity<ErrorResponse> r = handler.manejarBaseDeDatos(ex, req);

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(r.getBody().mensaje()).isEqualTo("Uno de los textos es demasiado largo para guardarse");
    }

    @Test
    void otroErrorDeBaseDeDatosResponde500() {
        ResponseEntity<ErrorResponse> r = handler.manejarBaseDeDatos(
                new DataRetrievalFailureException("ORA-01017: usuario o clave no válidos"), req);

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
        assertThat(r.getBody().mensaje()).isEqualTo("Ocurrió un error al acceder a la base de datos");
    }

    @Test
    void unaViolacionDeIntegridadResponde409() {
        ResponseEntity<ErrorResponse> r = handler.manejarIntegridad(
                new DataIntegrityViolationException("ORA-00001: restricción única violada"), req);

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(r.getBody().error()).isEqualTo("Conflict");
    }

    @Test
    void unAccesoDenegadoResponde403() {
        ResponseEntity<ErrorResponse> r = handler.manejarAcceso(new AccessDeniedException("denegado"), req);

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
    }

    @Test
    void unMetodoNoSoportadoResponde405() {
        ResponseEntity<ErrorResponse> r = handler.manejarMetodo(new HttpRequestMethodNotSupportedException("PATCH"), req);

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.METHOD_NOT_ALLOWED);
        assertThat(r.getBody().mensaje()).isEqualTo("Método PATCH no permitido en esta ruta");
    }

    @Test
    void unaRutaInexistenteResponde404() {
        ResponseEntity<ErrorResponse> r = handler.manejarRutaInexistente(
                new NoResourceFoundException(HttpMethod.GET, "api/otra"), req);

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(r.getBody().mensaje()).isEqualTo("La ruta solicitada no existe");
    }

    @Test
    void unErrorNoControladoResponde500SinDetalles() {
        ResponseEntity<ErrorResponse> r = handler.manejarGeneral(new IllegalStateException("NullPointer interno"), req);

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
        assertThat(r.getBody().mensaje()).isEqualTo("Ocurrió un error interno en el servidor");
        assertThat(r.getBody().detalles()).isNull();
    }

    private static InvalidFormatException formato(Class<?> tipo, String campo) {
        InvalidFormatException ex = new InvalidFormatException(null, "valor inválido", "OTRO", tipo);
        ex.prependPath(new Object(), campo);
        return ex;
    }

    private static HttpMessageNotReadableException noLegible(Throwable causa) {
        return new HttpMessageNotReadableException("JSON inválido", causa, new MockHttpInputMessage(new byte[0]));
    }
}
