package cl.agora.usuarios.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;

/**
 * Respuesta al pedir un código de recuperación. El código solo viaja en la respuesta cuando
 * app.recuperacion.mostrar-codigo=true (demo sin servidor de correo); si no, va null y no se serializa.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record RecuperacionResponse(String mensaje, String codigo, Instant expiraEn) {
}
