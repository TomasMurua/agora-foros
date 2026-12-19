package cl.agora.usuarios.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import cl.agora.usuarios.dto.LoginRequest;
import cl.agora.usuarios.dto.LoginResponse;
import cl.agora.usuarios.dto.MensajeResponse;
import cl.agora.usuarios.dto.RecuperacionResponse;
import cl.agora.usuarios.dto.RecuperacionRestablecerRequest;
import cl.agora.usuarios.dto.RecuperacionSolicitudRequest;
import cl.agora.usuarios.dto.RecuperacionVerificarRequest;
import cl.agora.usuarios.dto.UsuarioResponse;
import cl.agora.usuarios.exception.ApiException;
import cl.agora.usuarios.security.JsonSecurityHandlers;
import cl.agora.usuarios.security.JwtConfig;
import cl.agora.usuarios.security.SecurityConfig;
import cl.agora.usuarios.service.AuthService;
import cl.agora.usuarios.service.RecuperacionService;
import java.time.Instant;
import java.time.LocalDateTime;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(AuthController.class)
@Import({SecurityConfig.class, JwtConfig.class, JsonSecurityHandlers.class})
class AuthControllerTest {

    private static final Instant VENCE = Instant.parse("2026-12-19T12:10:00Z");

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private AuthService authService;
    @MockitoBean
    private RecuperacionService recuperacionService;

    @Test
    void elLoginEsPublicoYDevuelveElToken() throws Exception {
        UsuarioResponse camila = new UsuarioResponse(3L, "camila.diaz", "camila.diaz@agora.cl", "Camila Diaz",
                "USUARIO", true, LocalDateTime.of(2026, 11, 2, 10, 0));
        when(authService.login(any(LoginRequest.class))).thenReturn(new LoginResponse("abc.def.ghi", "Bearer", VENCE, camila));

        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"usuario\":\" camila.diaz \",\"password\":\"Usuario2026!\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").value("abc.def.ghi"))
                .andExpect(jsonPath("$.tipo").value("Bearer"))
                .andExpect(jsonPath("$.expiraEn").value("2026-12-19T12:10:00Z"))
                .andExpect(jsonPath("$.usuario.rol").value("USUARIO"));
        verify(authService).login(argThat(r -> "camila.diaz".equals(r.usuario())));
    }

    @Test
    void elLoginConCamposVaciosDevuelve400() throws Exception {
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"usuario\":\"   \",\"password\":\"\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detalles.usuario").value("Debe indicar el nombre de usuario o el correo"))
                .andExpect(jsonPath("$.detalles.password").value("La contraseña es obligatoria"));
        verifyNoInteractions(authService);
    }

    @Test
    void credencialesIncorrectasDevuelven401() throws Exception {
        when(authService.login(any(LoginRequest.class)))
                .thenThrow(ApiException.noAutorizado("Usuario o contraseña incorrectos"));

        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"usuario\":\"camila.diaz\",\"password\":\"Otra2026!\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value(401))
                .andExpect(jsonPath("$.mensaje").value("Usuario o contraseña incorrectos"))
                .andExpect(jsonPath("$.ruta").value("/api/auth/login"));
    }

    @Test
    void unaCuentaBloqueadaDevuelve403() throws Exception {
        when(authService.login(any(LoginRequest.class)))
                .thenThrow(ApiException.prohibido("La cuenta está bloqueada. Contacte a un administrador"));

        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"usuario\":\"camila.diaz\",\"password\":\"Usuario2026!\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.mensaje").value("La cuenta está bloqueada. Contacte a un administrador"));
    }

    @Test
    void pedirUnCodigoDeRecuperacionEsPublicoYNoMuestraElCodigo() throws Exception {
        when(recuperacionService.solicitar(any(RecuperacionSolicitudRequest.class)))
                .thenReturn(new RecuperacionResponse("Si el correo está registrado, enviamos un código", null, VENCE));

        mvc.perform(post("/api/auth/recuperacion").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"correo\":\" camila.diaz@agora.cl \"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mensaje").value("Si el correo está registrado, enviamos un código"))
                .andExpect(jsonPath("$.codigo").doesNotExist())
                .andExpect(jsonPath("$.expiraEn").value("2026-12-19T12:10:00Z"));
        verify(recuperacionService).solicitar(argThat(r -> "camila.diaz@agora.cl".equals(r.correo())));
    }

    @Test
    void pedirUnCodigoConUnCorreoInvalidoDevuelve400() throws Exception {
        mvc.perform(post("/api/auth/recuperacion").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"correo\":\"camila\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detalles.correo").value("El correo no tiene un formato válido"));
        verifyNoInteractions(recuperacionService);
    }

    @Test
    void demasiadosPedidosDevuelven429() throws Exception {
        when(recuperacionService.solicitar(any(RecuperacionSolicitudRequest.class)))
                .thenThrow(ApiException.demasiadasSolicitudes("Hubo demasiados intentos con este correo"));

        mvc.perform(post("/api/auth/recuperacion").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"correo\":\"camila.diaz@agora.cl\"}"))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.status").value(429))
                .andExpect(jsonPath("$.error").value("Too Many Requests"));
    }

    @Test
    void verificarElCodigoEsPublico() throws Exception {
        when(recuperacionService.verificar(any(RecuperacionVerificarRequest.class)))
                .thenReturn(new MensajeResponse("Código verificado. Ahora elige tu nueva contraseña"));

        mvc.perform(post("/api/auth/recuperacion/verificar").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"correo\":\"camila.diaz@agora.cl\",\"codigo\":\" 123456 \"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mensaje").value("Código verificado. Ahora elige tu nueva contraseña"));
        verify(recuperacionService).verificar(argThat(r -> "123456".equals(r.codigo())));
    }

    @Test
    void unCodigoQueNoTieneSeisDigitosDevuelve400() throws Exception {
        mvc.perform(post("/api/auth/recuperacion/verificar").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"correo\":\"camila.diaz@agora.cl\",\"codigo\":\"12a45\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detalles.codigo").value("El código tiene 6 dígitos"));
        verifyNoInteractions(recuperacionService);
    }

    @Test
    void unCodigoIncorrectoDevuelve400ConLosIntentosQueQuedan() throws Exception {
        when(recuperacionService.verificar(any(RecuperacionVerificarRequest.class)))
                .thenThrow(ApiException.solicitudInvalida("El código no es correcto. Te quedan 2 intentos"));

        mvc.perform(post("/api/auth/recuperacion/verificar").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"correo\":\"camila.diaz@agora.cl\",\"codigo\":\"000000\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensaje").value("El código no es correcto. Te quedan 2 intentos"));
    }

    @Test
    void restablecerLaClaveEsPublico() throws Exception {
        when(recuperacionService.restablecer(any(RecuperacionRestablecerRequest.class)))
                .thenReturn(new MensajeResponse("Tu contraseña cambió. Ya puedes iniciar sesión"));

        mvc.perform(post("/api/auth/recuperacion/restablecer").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"correo\":\"camila.diaz@agora.cl\",\"codigo\":\"123456\",\"password\":\"Nueva#Clave9\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mensaje").value("Tu contraseña cambió. Ya puedes iniciar sesión"));
    }

    @Test
    void restablecerConUnaClaveDebilDevuelve400() throws Exception {
        mvc.perform(post("/api/auth/recuperacion/restablecer").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"correo\":\"camila.diaz@agora.cl\",\"codigo\":\"123456\",\"password\":\"Corta1!\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detalles.password").value("La contraseña debe tener entre 8 y 20 caracteres"));
        verifyNoInteractions(recuperacionService);
    }
}
