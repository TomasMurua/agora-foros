package cl.agora.usuarios.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;

/** Paso 1 de la recuperación de contraseña: el correo de la cuenta. */
public record RecuperacionSolicitudRequest(
        @NotBlank(message = "El correo es obligatorio")
        @Email(message = "El correo no tiene un formato válido")
        String correo) {

    public RecuperacionSolicitudRequest {
        correo = Textos.limpiar(correo);
    }
}
