package cl.agora.usuarios.controller;

import cl.agora.usuarios.dto.LoginRequest;
import cl.agora.usuarios.dto.LoginResponse;
import cl.agora.usuarios.dto.MensajeResponse;
import cl.agora.usuarios.dto.RecuperacionResponse;
import cl.agora.usuarios.dto.RecuperacionRestablecerRequest;
import cl.agora.usuarios.dto.RecuperacionSolicitudRequest;
import cl.agora.usuarios.dto.RecuperacionVerificarRequest;
import cl.agora.usuarios.service.AuthService;
import cl.agora.usuarios.service.RecuperacionService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthService authService;
    private final RecuperacionService recuperacionService;

    /** Inicio de sesion con nombre de usuario o correo. Devuelve un token JWT valido por 2 horas. */
    @PostMapping("/login")
    public ResponseEntity<LoginResponse> login(@Valid @RequestBody LoginRequest req) {
        return ResponseEntity.ok(authService.login(req));
    }

    /** Recuperación de contraseña, paso 1: genera un código de 6 dígitos para el correo. */
    @PostMapping("/recuperacion")
    public ResponseEntity<RecuperacionResponse> solicitarRecuperacion(@Valid @RequestBody RecuperacionSolicitudRequest req) {
        return ResponseEntity.ok(recuperacionService.solicitar(req));
    }

    /** Paso 2: comprueba el código (3 intentos como máximo). */
    @PostMapping("/recuperacion/verificar")
    public ResponseEntity<MensajeResponse> verificarCodigo(@Valid @RequestBody RecuperacionVerificarRequest req) {
        return ResponseEntity.ok(recuperacionService.verificar(req));
    }

    /** Paso 3: guarda la contraseña nueva. */
    @PostMapping("/recuperacion/restablecer")
    public ResponseEntity<MensajeResponse> restablecer(@Valid @RequestBody RecuperacionRestablecerRequest req) {
        return ResponseEntity.ok(recuperacionService.restablecer(req));
    }
}
