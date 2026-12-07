package cl.agora.usuarios.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

/** Paso 2 de la recuperación de contraseña: el código de 6 dígitos. */
public record RecuperacionVerificarRequest(
        @NotBlank(message = "El correo es obligatorio")
        @Email(message = "El correo no tiene un formato válido")
        String correo,

        @NotBlank(message = "El código es obligatorio")
        @Pattern(regexp = "^\\d{6}$", message = "El código tiene 6 dígitos")
        String codigo) {

    public RecuperacionVerificarRequest {
        correo = Textos.limpiar(correo);
        codigo = Textos.limpiar(codigo);
    }
}
