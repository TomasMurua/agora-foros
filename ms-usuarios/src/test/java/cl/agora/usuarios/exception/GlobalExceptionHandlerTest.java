package cl.agora.usuarios.exception;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.core.JsonParseException;
import com.fasterxml.jackson.databind.exc.InvalidFormatException;
import java.sql.SQLException;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.mock.http.MockHttpInputMessage;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;

class GlobalExceptionHandlerTest {

    private final GlobalExceptionHandler handler = new GlobalExceptionHandler();
    private final MockHttpServletRequest req = new MockHttpServletRequest("PUT", "/api/usuarios/3");

    enum Estado { ACTIVO, BLOQUEADO }

    @Test
    void unaApiExceptionRespondeConSuCodigoYMensaje() {
        ResponseEntity<ErrorResponse> r = handler.manejarApi(ApiException.conflicto("Ya existe"), req);

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(r.getBody().status()).isEqualTo(409);
        assertThat(r.getBody().error()).isEqualTo("Conflict");
        assertThat(r.getBody().mensaje()).isEqualTo("Ya existe");
        assertThat(r.getBody().ruta()).isEqualTo("/api/usuarios/3");
        assertThat(r.getBody().timestamp()).isNotNull();
        assertThat(r.getBody().detalles()).isNull();
    }

    @Test
    void unValorInvalidoDeEnumListaLosValoresPermitidos() {
        InvalidFormatException causa = InvalidFormatException.from(null, "valor invalido", "PAUSADO", Estado.class);
        causa.prependPath(new Object(), "estado");

        ResponseEntity<ErrorResponse> r = handler.manejarJsonInvalido(ilegible(causa), req);

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(r.getBody().mensaje())
                .isEqualTo("El campo 'estado' tiene un valor inválido. Valores permitidos: [ACTIVO, BLOQUEADO]");
    }

    @Test
    void unValorDeOtroTipoSoloIndicaElCampo() {
        InvalidFormatException causa = InvalidFormatException.from(null, "valor invalido", "abc", Long.class);
        causa.prependPath(new Object(), "rolId");

        assertThat(handler.manejarJsonInvalido(ilegible(causa), req).getBody().mensaje())
                .isEqualTo("El campo 'rolId' tiene un valor inválido");
    }

    @Test
    void unFormatoInvalidoSinTipoDestinoSoloIndicaElCampo() {
        InvalidFormatException causa = InvalidFormatException.from(null, "valor invalido", "abc", null);
        causa.prependPath(new Object(), "activo");

        assertThat(handler.manejarJsonInvalido(ilegible(causa), req).getBody().mensaje())
                .isEqualTo("El campo 'activo' tiene un valor inválido");
    }

    @Test
    void unFormatoInvalidoSinRutaUsaElMensajeGeneral() {
        InvalidFormatException causa = InvalidFormatException.from(null, "valor invalido", "abc", Long.class);

        assertThat(handler.manejarJsonInvalido(ilegible(causa), req).getBody().mensaje())
                .isEqualTo("El cuerpo de la solicitud no es un JSON válido");
    }

    @Test
    void unJsonMalFormadoUsaElMensajeGeneral() {
        ResponseEntity<ErrorResponse> r = handler.manejarJsonInvalido(
                ilegible(new JsonParseException(null, "token inesperado")), req);

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(r.getBody().mensaje()).isEqualTo("El cuerpo de la solicitud no es un JSON válido");
    }

    @Test
    void unTextoQueNoCabeEnLaColumnaDeOracleResponde400() {
        DataAccessResourceFailureException ex = new DataAccessResourceFailureException("no se pudo guardar",
                new SQLException("ORA-12899: el valor es demasiado grande para la columna NOMBRE_COMPLETO"));

        ResponseEntity<ErrorResponse> r = handler.manejarBaseDeDatos(ex, req);

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(r.getBody().mensaje()).isEqualTo("Uno de los textos es demasiado largo para guardarse");
    }

    @Test
    void otroErrorDeBaseDeDatosResponde500SinDetallesInternos() {
        DataAccessResourceFailureException ex = new DataAccessResourceFailureException("sin conexion",
                new SQLException("ORA-12541: no hay listener"));

        ResponseEntity<ErrorResponse> r = handler.manejarBaseDeDatos(ex, req);

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
        assertThat(r.getBody().mensaje()).isEqualTo("Ocurrió un error al acceder a la base de datos")
                .doesNotContain("ORA-");
    }

    @Test
    void unErrorDeBaseDeDatosSinMensajeNoFalla() {
        ResponseEntity<ErrorResponse> r = handler.manejarBaseDeDatos(new DataAccessResourceFailureException(null), req);

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
    }

    @Test
    void unaRestriccionDeLaBaseDeDatosResponde409() {
        DataIntegrityViolationException ex = new DataIntegrityViolationException("duplicado",
                new SQLException("ORA-00001: restricción única violada"));

        ResponseEntity<ErrorResponse> r = handler.manejarIntegridad(ex, req);

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(r.getBody().mensaje()).isEqualTo("La operación viola una restricción de la base de datos");
    }

    @Test
    void unAccesoDenegadoResponde403() {
        ResponseEntity<ErrorResponse> r = handler.manejarAcceso(new AccessDeniedException("denegado"), req);

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(r.getBody().mensaje()).isEqualTo("No tiene permisos para realizar esta operación");
    }

    @Test
    void unMetodoNoSoportadoResponde405() {
        ResponseEntity<ErrorResponse> r = handler.manejarMetodo(new HttpRequestMethodNotSupportedException("PATCH"), req);

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.METHOD_NOT_ALLOWED);
        assertThat(r.getBody().mensaje()).isEqualTo("Método PATCH no permitido en esta ruta");
    }

    @Test
    void unErrorNoControladoResponde500SinElMensajeOriginal() {
        ResponseEntity<ErrorResponse> r = handler.manejarGeneral(new IllegalStateException("detalle interno"), req);

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
        assertThat(r.getBody().mensaje()).isEqualTo("Ocurrió un error interno en el servidor");
    }

    private static HttpMessageNotReadableException ilegible(Throwable causa) {
        return new HttpMessageNotReadableException("JSON ilegible", causa, new MockHttpInputMessage(new byte[0]));
    }
}
