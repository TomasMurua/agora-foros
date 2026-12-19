package cl.agora.usuarios.controller;

import static org.hamcrest.Matchers.endsWith;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import cl.agora.usuarios.dto.UsuarioActualizarRequest;
import cl.agora.usuarios.dto.UsuarioCrearRequest;
import cl.agora.usuarios.dto.UsuarioResponse;
import cl.agora.usuarios.exception.ApiException;
import cl.agora.usuarios.hateoas.UsuarioModelAssembler;
import cl.agora.usuarios.security.JsonSecurityHandlers;
import cl.agora.usuarios.security.JwtConfig;
import cl.agora.usuarios.security.SecurityConfig;
import cl.agora.usuarios.service.UsuarioService;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(UsuarioController.class)
@Import({SecurityConfig.class, JwtConfig.class, JsonSecurityHandlers.class, UsuarioModelAssembler.class})
class UsuarioControllerTest {

    @Autowired
    private MockMvc mvc;
    @Autowired
    private JwtAuthenticationConverter conversor;
    @Autowired
    private JwtEncoder jwtEncoder;

    @MockitoBean
    private UsuarioService usuarioService;

    private final UsuarioResponse camila = new UsuarioResponse(3L, "camila.diaz", "camila.diaz@agora.cl",
            "Camila Diaz", "USUARIO", true, LocalDateTime.of(2026, 11, 2, 10, 0));

    @Test
    void adminListaLosUsuariosConEnlaces() throws Exception {
        when(usuarioService.listar("USUARIO")).thenReturn(List.of(camila));

        mvc.perform(get("/api/usuarios").param("rol", "USUARIO").with(sesion(1L, "admin", "ADMIN")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$._embedded.usuarios[0].nombreUsuario").value("camila.diaz"))
                .andExpect(jsonPath("$._embedded.usuarios[0]._links.self.href").value("http://localhost/api/usuarios/3"))
                .andExpect(jsonPath("$._links.self.href").value("http://localhost/api/usuarios?rol=USUARIO"));
    }

    @Test
    void moderadorTambienPuedeListarUsuarios() throws Exception {
        when(usuarioService.listar(null)).thenReturn(List.of());

        mvc.perform(get("/api/usuarios").with(sesion(2L, "moderador", "MODERADOR")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$._links.self.href").value("http://localhost/api/usuarios{?rol}"))
                .andExpect(jsonPath("$._links.self.templated").value(true));
    }

    @Test
    void unUsuarioComunNoPuedeListarUsuarios() throws Exception {
        mvc.perform(get("/api/usuarios").with(sesion(3L, "camila.diaz", "USUARIO")))
                .andExpect(status().isForbidden())
                .andExpect(header().string(HttpHeaders.CONTENT_TYPE, "application/json;charset=UTF-8"))
                .andExpect(jsonPath("$.status").value(403))
                .andExpect(jsonPath("$.error").value("Forbidden"))
                .andExpect(jsonPath("$.mensaje").value("Su rol no tiene permisos para esta operación"))
                .andExpect(jsonPath("$.ruta").value("/api/usuarios"));
        verifyNoInteractions(usuarioService);
    }

    @Test
    void sinTokenNoSePuedeListarUsuarios() throws Exception {
        mvc.perform(get("/api/usuarios"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value(401))
                .andExpect(jsonPath("$.mensaje").value("Debe iniciar sesión: falta el token o no es válido"))
                .andExpect(jsonPath("$.ruta").value("/api/usuarios"));
    }

    @Test
    void unTokenFirmadoPorElServicioDaAccesoSegunSuRol() throws Exception {
        when(usuarioService.listar(null)).thenReturn(List.of(camila));

        mvc.perform(get("/api/usuarios").header(HttpHeaders.AUTHORIZATION, "Bearer " + firmar(jwtEncoder, "ADMIN", 600)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$._embedded.usuarios[0].id").value(3));
        mvc.perform(get("/api/usuarios").header(HttpHeaders.AUTHORIZATION, "Bearer " + firmar(jwtEncoder, "USUARIO", 600)))
                .andExpect(status().isForbidden());
    }

    @Test
    void unTokenVencidoDevuelve401() throws Exception {
        mvc.perform(get("/api/usuarios/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + firmar(jwtEncoder, "ADMIN", -3600)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.mensaje").value("Debe iniciar sesión: falta el token o no es válido"));
        verifyNoInteractions(usuarioService);
    }

    @Test
    void unTokenFirmadoConOtraClaveDevuelve401() throws Exception {
        JwtEncoder ajeno = new NimbusJwtEncoder(new ImmutableSecret<>(new SecretKeySpec(
                "otra-clave-que-no-es-la-del-servicio-2026".getBytes(StandardCharsets.UTF_8), "HmacSHA256")));

        mvc.perform(get("/api/usuarios/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + firmar(ajeno, "ADMIN", 600)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value(401));
    }

    @Test
    void unTokenMalFormadoDevuelve401() throws Exception {
        mvc.perform(get("/api/usuarios/me").header(HttpHeaders.AUTHORIZATION, "Bearer no-es-un-jwt"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.ruta").value("/api/usuarios/me"));
    }

    @Test
    void miCuentaUsaLosDatosDelToken() throws Exception {
        when(usuarioService.obtener(eq(3L), any())).thenReturn(camila);

        mvc.perform(get("/api/usuarios/me").with(sesion(3L, "camila.diaz", "USUARIO")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nombreUsuario").value("camila.diaz"))
                .andExpect(jsonPath("$.rol").value("USUARIO"))
                .andExpect(jsonPath("$._links.usuarios.href").value("http://localhost/api/usuarios{?rol}"));
        verify(usuarioService).obtener(eq(3L),
                argThat(a -> a.id() == 3L && "camila.diaz".equals(a.nombreUsuario()) && "USUARIO".equals(a.rol())));
    }

    @Test
    void unModeradorVeOtraCuenta() throws Exception {
        when(usuarioService.obtener(eq(3L), any())).thenReturn(camila);

        mvc.perform(get("/api/usuarios/3").with(sesion(2L, "moderador", "MODERADOR")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.correo").value("camila.diaz@agora.cl"))
                .andExpect(jsonPath("$._links.self.href").value("http://localhost/api/usuarios/3"));
        verify(usuarioService).obtener(eq(3L), argThat(a -> a.esModerador() && a.id() == 2L));
    }

    @Test
    void obtenerOtraCuentaSinPermisoDevuelve403() throws Exception {
        when(usuarioService.obtener(eq(4L), any())).thenThrow(ApiException.prohibido("Solo puede consultar su propia cuenta"));

        mvc.perform(get("/api/usuarios/4").with(sesion(3L, "camila.diaz", "USUARIO")))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.mensaje").value("Solo puede consultar su propia cuenta"))
                .andExpect(jsonPath("$.ruta").value("/api/usuarios/4"));
    }

    @Test
    void obtenerUnUsuarioInexistenteDevuelve404() throws Exception {
        when(usuarioService.obtener(eq(99L), any())).thenThrow(ApiException.noEncontrado("No existe el usuario con id 99"));

        mvc.perform(get("/api/usuarios/99").with(sesion(1L, "admin", "ADMIN")))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.mensaje").value("No existe el usuario con id 99"));
    }

    @Test
    void unIdQueNoEsNumeroDevuelve400() throws Exception {
        mvc.perform(get("/api/usuarios/abc").with(sesion(1L, "admin", "ADMIN")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensaje").value("El parámetro 'id' tiene un valor inválido"));
    }

    @Test
    void elRegistroPublicoNoNecesitaTokenYDevuelve201ConLocation() throws Exception {
        UsuarioResponse nuevo = new UsuarioResponse(6L, "nuevo.user", "nuevo@correo.cl", "Nuevo Usuario", "USUARIO",
                true, LocalDateTime.of(2026, 12, 19, 9, 0));
        when(usuarioService.crear(any(UsuarioCrearRequest.class), isNull())).thenReturn(nuevo);

        mvc.perform(post("/api/usuarios").contentType(MediaType.APPLICATION_JSON).content("""
                        {"nombreUsuario":" nuevo.user ","correo":"nuevo@correo.cl","password":"Clave2026!",
                         "nombreCompleto":"Nuevo Usuario"}
                        """))
                .andExpect(status().isCreated())
                .andExpect(header().string(HttpHeaders.LOCATION, "http://localhost/api/usuarios/6"))
                .andExpect(jsonPath("$.id").value(6))
                .andExpect(jsonPath("$.fechaRegistro").value("2026-12-19T09:00:00"))
                .andExpect(jsonPath("$.password").doesNotExist());
        verify(usuarioService).crear(argThat(r -> "nuevo.user".equals(r.nombreUsuario()) && r.rolId() == null), isNull());
    }

    @Test
    void unAdminRegistraConSuTokenYElServicioLoRecibe() throws Exception {
        when(usuarioService.crear(any(UsuarioCrearRequest.class), any())).thenReturn(camila);

        mvc.perform(post("/api/usuarios").with(sesion(1L, "admin", "ADMIN")).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"nombreUsuario":"camila.diaz","correo":"camila.diaz@agora.cl","password":"Clave2026!",
                                 "nombreCompleto":"Camila Diaz","rolId":2}
                                """))
                .andExpect(status().isCreated());
        verify(usuarioService).crear(argThat(r -> r.rolId() == 2L), argThat(a -> a.esAdmin() && a.id() == 1L));
    }

    @Test
    void elRegistroConDatosInvalidosDevuelve400ConElDetallePorCampo() throws Exception {
        mvc.perform(post("/api/usuarios").contentType(MediaType.APPLICATION_JSON).content("""
                        {"nombreUsuario":"ab","correo":"no-es-correo","password":"Clave2026","nombreCompleto":"Nuevo"}
                        """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensaje").value("La solicitud tiene datos inválidos"))
                .andExpect(jsonPath("$.detalles.nombreUsuario").value("El nombre de usuario debe tener entre 3 y 30 caracteres"))
                .andExpect(jsonPath("$.detalles.correo").value("El correo no tiene un formato válido"))
                .andExpect(jsonPath("$.detalles.password").value(
                        "La contraseña debe tener mayúscula, minúscula, número y carácter especial, y no puede tener espacios"))
                .andExpect(jsonPath("$.detalles.nombreCompleto").doesNotExist());
        verifyNoInteractions(usuarioService);
    }

    @Test
    void unRegistroConCorreoRepetidoDevuelve409() throws Exception {
        when(usuarioService.crear(any(UsuarioCrearRequest.class), isNull()))
                .thenThrow(ApiException.conflicto("El correo camila.diaz@agora.cl ya está registrado"));

        mvc.perform(post("/api/usuarios").contentType(MediaType.APPLICATION_JSON).content("""
                        {"nombreUsuario":"camila2","correo":"camila.diaz@agora.cl","password":"Clave2026!",
                         "nombreCompleto":"Camila"}
                        """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409))
                .andExpect(jsonPath("$.mensaje").value("El correo camila.diaz@agora.cl ya está registrado"));
    }

    @Test
    void unJsonMalFormadoDevuelve400() throws Exception {
        mvc.perform(post("/api/usuarios").contentType(MediaType.APPLICATION_JSON).content("{\"nombreUsuario\": "))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensaje").value("El cuerpo de la solicitud no es un JSON válido"));
        verifyNoInteractions(usuarioService);
    }

    @Test
    void unValorDeTipoIncorrectoIndicaElCampo() throws Exception {
        mvc.perform(put("/api/usuarios/3").with(sesion(1L, "admin", "ADMIN")).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"rolId\":\"dos\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensaje").value("El campo 'rolId' tiene un valor inválido"));
    }

    @Test
    void unUsuarioActualizaSuCuenta() throws Exception {
        UsuarioResponse actualizada = new UsuarioResponse(3L, "camila.diaz", "camila.diaz@agora.cl",
                "Camila Diaz Rojas", "USUARIO", true, LocalDateTime.of(2026, 11, 2, 10, 0));
        when(usuarioService.actualizar(eq(3L), any(UsuarioActualizarRequest.class), any())).thenReturn(actualizada);

        mvc.perform(put("/api/usuarios/3").with(sesion(3L, "camila.diaz", "USUARIO"))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"nombreCompleto\":\"  Camila Diaz Rojas \"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nombreCompleto").value("Camila Diaz Rojas"))
                .andExpect(jsonPath("$._links.self.href").value("http://localhost/api/usuarios/3"));
        verify(usuarioService).actualizar(eq(3L), argThat(r -> "Camila Diaz Rojas".equals(r.nombreCompleto())),
                argThat(a -> a.esElMismo(3L)));
    }

    @Test
    void actualizarConUnNombreInvalidoDevuelve400() throws Exception {
        mvc.perform(put("/api/usuarios/3").with(sesion(3L, "camila.diaz", "USUARIO"))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"nombreCompleto\":\"Camila 2\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detalles.nombreCompleto").value("El nombre completo solo admite letras y espacios"));
        verifyNoInteractions(usuarioService);
    }

    @Test
    void actualizarConElCorreoVacioDevuelve400() throws Exception {
        mvc.perform(put("/api/usuarios/3").with(sesion(3L, "camila.diaz", "USUARIO"))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"correo\":\"   \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detalles.correo").value("El correo no puede quedar vacío"));
        verifyNoInteractions(usuarioService);
    }

    @Test
    void actualizarSinTokenDevuelve401() throws Exception {
        mvc.perform(put("/api/usuarios/3").contentType(MediaType.APPLICATION_JSON).content("{\"nombreCompleto\":\"Camila\"}"))
                .andExpect(status().isUnauthorized());
        verifyNoInteractions(usuarioService);
    }

    @Test
    void eliminarDevuelveUnMensaje() throws Exception {
        mvc.perform(delete("/api/usuarios/3").with(sesion(3L, "camila.diaz", "USUARIO")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mensaje").value("Usuario 3 eliminado correctamente"));
        verify(usuarioService).eliminar(eq(3L), argThat(a -> a.id() == 3L));
    }

    @Test
    void unAdminNoPuedeEliminarSuPropiaCuenta() throws Exception {
        org.mockito.Mockito.doThrow(ApiException.conflicto("Un administrador no puede eliminar su propia cuenta"))
                .when(usuarioService).eliminar(eq(1L), any());

        mvc.perform(delete("/api/usuarios/1").with(sesion(1L, "admin", "ADMIN")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.mensaje").value("Un administrador no puede eliminar su propia cuenta"));
    }

    @Test
    void eliminarSinTokenDevuelve401() throws Exception {
        mvc.perform(delete("/api/usuarios/3")).andExpect(status().isUnauthorized());
        verify(usuarioService, never()).eliminar(any(), any());
    }

    @Test
    void unMetodoNoSoportadoDevuelve405() throws Exception {
        mvc.perform(patch("/api/usuarios/3").with(sesion(1L, "admin", "ADMIN")))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(jsonPath("$.mensaje").value("Método PATCH no permitido en esta ruta"));
    }

    @Test
    void unaRutaInexistenteDevuelve404() throws Exception {
        mvc.perform(get("/api/no-existe").with(sesion(1L, "admin", "ADMIN")))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.mensaje").value("La ruta solicitada no existe"));
    }

    @Test
    void unErrorInesperadoDevuelve500SinDetallesInternos() throws Exception {
        when(usuarioService.obtener(eq(3L), any())).thenThrow(new IllegalStateException("fallo interno"));

        mvc.perform(get("/api/usuarios/3").with(sesion(3L, "camila.diaz", "USUARIO")))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.mensaje").value("Ocurrió un error interno en el servidor"));
    }

    @Test
    void corsPermiteAlFrontendConfigurado() throws Exception {
        mvc.perform(options("/api/usuarios")
                        .header(HttpHeaders.ORIGIN, "http://localhost:4200")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "POST")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_HEADERS, "Authorization, Content-Type"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "http://localhost:4200"))
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_METHODS, endsWith("OPTIONS")));
    }

    @Test
    void corsRechazaUnOrigenDesconocido() throws Exception {
        mvc.perform(options("/api/usuarios")
                        .header(HttpHeaders.ORIGIN, "https://sitio-ajeno.example")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "POST"))
                .andExpect(status().isForbidden());
    }

    private JwtRequestPostProcessor sesion(Long uid, String usuario, String rol) {
        return jwt().jwt(j -> j.subject(usuario).claim("uid", uid).claim("rol", rol))
                .authorities(j -> conversor.convert(j).getAuthorities());
    }

    private static String firmar(JwtEncoder encoder, String rol, long segundosDeVigencia) {
        Instant ahora = Instant.now();
        Instant expira = ahora.plusSeconds(segundosDeVigencia);
        JwtClaimsSet claims = JwtClaimsSet.builder()
                .issuer("ms-usuarios")
                .subject("admin")
                .issuedAt(expira.minusSeconds(7200))
                .expiresAt(expira)
                .claim("uid", 1L)
                .claim("rol", rol)
                .build();
        return encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims)).getTokenValue();
    }
}
