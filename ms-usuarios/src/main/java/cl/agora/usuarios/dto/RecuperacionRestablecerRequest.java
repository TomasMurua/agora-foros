package cl.agora.usuarios.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Paso 3 de la recuperación de contraseña: el código ya verificado y la clave nueva. */
public record RecuperacionRestablecerRequest(
        @NotBlank(message = "El correo es obligatorio")
        @Email(message = "El correo no tiene un formato válido")
        String correo,

        @NotBlank(message = "El código es obligatorio")
        @Pattern(regexp = "^\\d{6}$", message = "El código tiene 6 dígitos")
        String codigo,

        @NotBlank(message = "La contraseña es obligatoria")
        @Size(min = 8, max = 20, message = "La contraseña debe tener entre 8 y 20 caracteres")
        @Pattern(regexp = "^(?=.*[A-ZÁÉÍÓÚÑ])(?=.*[a-záéíóúñ])(?=.*\\d)(?=.*[^A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ\\s])\\S+$",
                message = "La contraseña debe tener mayúscula, minúscula, número y carácter especial, y no puede tener espacios")
        String password) {

    public RecuperacionRestablecerRequest {
        correo = Textos.limpiar(correo);
        codigo = Textos.limpiar(codigo);
    }
}
