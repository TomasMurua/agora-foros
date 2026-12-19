package cl.agora.usuarios.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

import cl.agora.usuarios.dto.RecuperacionResponse;
import cl.agora.usuarios.dto.RecuperacionRestablecerRequest;
import cl.agora.usuarios.dto.RecuperacionSolicitudRequest;
import cl.agora.usuarios.dto.RecuperacionVerificarRequest;
import cl.agora.usuarios.exception.ApiException;
import cl.agora.usuarios.model.Rol;
import cl.agora.usuarios.model.Usuario;
import cl.agora.usuarios.repository.UsuarioRepository;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

@ExtendWith(MockitoExtension.class)
class RecuperacionServiceTest {

    private static final String CORREO = "camila.diaz@agora.cl";

    @Mock
    private UsuarioRepository usuarioRepository;

    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder(4);
    private final RelojAjustable reloj = new RelojAjustable(Instant.parse("2026-12-07T15:00:00Z"));
    private RecuperacionService service;
    private Usuario camila;

    @BeforeEach
    void setUp() {
        service = new RecuperacionService(usuarioRepository, encoder, true, 10, reloj);
        camila = new Usuario();
        camila.setId(3L);
        camila.setNombreUsuario("camila.diaz");
        camila.setCorreo(CORREO);
        camila.setPasswordHash(encoder.encode("Usuario2026!"));
        Rol rol = new Rol();
        rol.setNombre(Rol.USUARIO);
        camila.setRol(rol);
        camila.setActivo(true);
    }

    @Test
    void elCodigoTieneSeisDigitosYPermiteCambiarLaClave() {
        when(usuarioRepository.findByCorreoIgnoreCase(CORREO)).thenReturn(Optional.of(camila));
        when(usuarioRepository.findById(3L)).thenReturn(Optional.of(camila));

        RecuperacionResponse r = service.solicitar(new RecuperacionSolicitudRequest(" Camila.Diaz@agora.cl "));
        assertThat(r.codigo()).matches("\\d{6}");
        assertThat(r.expiraEn()).isEqualTo(Instant.parse("2026-12-07T15:10:00Z"));

        service.verificar(new RecuperacionVerificarRequest(CORREO, r.codigo()));
        service.restablecer(new RecuperacionRestablecerRequest(CORREO, r.codigo(), "Nueva#Clave9"));

        assertThat(encoder.matches("Nueva#Clave9", camila.getPasswordHash())).isTrue();
        // El código ya se usó
        assertThatThrownBy(() -> service.verificar(new RecuperacionVerificarRequest(CORREO, r.codigo())))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("No hay un código vigente");
    }

    @Test
    void unCorreoDesconocidoRecibeLaMismaRespuestaSinCodigo() {
        when(usuarioRepository.findByCorreoIgnoreCase("nadie@agora.cl")).thenReturn(Optional.empty());

        RecuperacionResponse r = service.solicitar(new RecuperacionSolicitudRequest("nadie@agora.cl"));
        assertThat(r.codigo()).isNull();
        assertThat(r.mensaje()).startsWith("Si el correo está registrado");
        // Misma forma que con una cuenta real: también trae el vencimiento
        assertThat(r.expiraEn()).isEqualTo(Instant.parse("2026-12-07T15:10:00Z"));
    }

    @Test
    void pedirCodigosNuevosNoReiniciaLosFallos() {
        when(usuarioRepository.findByCorreoIgnoreCase(CORREO)).thenReturn(Optional.of(camila));
        String primero = service.solicitar(new RecuperacionSolicitudRequest(CORREO)).codigo();
        fallar(3, primero);
        String segundo = service.solicitar(new RecuperacionSolicitudRequest(CORREO)).codigo();
        fallar(2, segundo);

        // Van 5 fallos en la hora: ni el código correcto sirve, ni se puede pedir otro
        assertThatThrownBy(() -> service.verificar(new RecuperacionVerificarRequest(CORREO, segundo)))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
        assertThatThrownBy(() -> service.solicitar(new RecuperacionSolicitudRequest(CORREO)))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.TOO_MANY_REQUESTS);

        // Pasada la hora, el correo vuelve a poder pedir un código
        reloj.avanzar(Duration.ofMinutes(61));
        assertThat(service.solicitar(new RecuperacionSolicitudRequest(CORREO)).codigo()).matches("\\d{6}");
    }

    @Test
    void soloSePuedenPedirCincoCodigosPorHoraAunqueElCorreoNoExista() {
        when(usuarioRepository.findByCorreoIgnoreCase("nadie@agora.cl")).thenReturn(Optional.empty());
        for (int i = 0; i < 5; i++) {
            service.solicitar(new RecuperacionSolicitudRequest("nadie@agora.cl"));
        }
        assertThatThrownBy(() -> service.solicitar(new RecuperacionSolicitudRequest("nadie@agora.cl")))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
    }

    @Test
    void verificarConUnCorreoSinCuentaRespondeIgualQueConUnaCuentaReal() {
        when(usuarioRepository.findByCorreoIgnoreCase(CORREO)).thenReturn(Optional.of(camila));
        when(usuarioRepository.findByCorreoIgnoreCase("nadie@agora.cl")).thenReturn(Optional.empty());
        String real = service.solicitar(new RecuperacionSolicitudRequest(CORREO)).codigo();
        service.solicitar(new RecuperacionSolicitudRequest("nadie@agora.cl"));
        String malo = real.equals("000000") ? "111111" : "000000";

        assertThatThrownBy(() -> service.verificar(new RecuperacionVerificarRequest(CORREO, malo)))
                .hasMessage("El código no es correcto. Te quedan 2 intentos");
        assertThatThrownBy(() -> service.verificar(new RecuperacionVerificarRequest("nadie@agora.cl", malo)))
                .hasMessage("El código no es correcto. Te quedan 2 intentos");
    }

    @Test
    void laLimpiezaSacaDeMemoriaLosCorreosSinActividadEnLaUltimaHora() {
        when(usuarioRepository.findByCorreoIgnoreCase("nadie@agora.cl")).thenReturn(Optional.empty());
        service.solicitar(new RecuperacionSolicitudRequest("nadie@agora.cl"));

        reloj.avanzar(Duration.ofMinutes(30));
        service.limpiar();
        assertThat(service.correosEnMemoria()).isEqualTo(1);

        reloj.avanzar(Duration.ofMinutes(31));
        service.limpiar();
        assertThat(service.correosEnMemoria()).isZero();
        assertThatThrownBy(() -> service.verificar(new RecuperacionVerificarRequest("nadie@agora.cl", "123456")))
                .hasMessageContaining("No hay un código vigente");
    }

    @Test
    void alLlegarAlTopeSeDescartanLosCorreosSinCuentaYNoLosDeCuentasReales() {
        when(usuarioRepository.findByCorreoIgnoreCase(CORREO)).thenReturn(Optional.of(camila));
        String codigo = service.solicitar(new RecuperacionSolicitudRequest(CORREO)).codigo();
        for (int i = 0; i < RecuperacionService.MAX_CORREOS; i++) {
            service.solicitar(new RecuperacionSolicitudRequest("azar" + i + "@prueba.cl"));
        }

        // Nadie queda bloqueado por el tope, y el código de la cuenta real sigue vigente
        assertThat(service.correosEnMemoria()).isLessThanOrEqualTo(RecuperacionService.MAX_CORREOS);
        assertThat(service.verificar(new RecuperacionVerificarRequest(CORREO, codigo)).mensaje())
                .startsWith("Código verificado");
    }

    @Test
    void verificarSinHaberPedidoCodigoResponde400() {
        assertThatThrownBy(() -> service.verificar(new RecuperacionVerificarRequest("otro@agora.cl", "123456")))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("No hay un código vigente");
    }

    private void fallar(int veces, String correcto) {
        String malo = correcto.equals("000000") ? "111111" : "000000";
        for (int i = 0; i < veces; i++) {
            assertThatThrownBy(() -> service.verificar(new RecuperacionVerificarRequest(CORREO, malo)))
                    .isInstanceOf(ApiException.class);
        }
    }

    @Test
    void unaCuentaBloqueadaNoRecibeCodigo() {
        camila.setActivo(false);
        when(usuarioRepository.findByCorreoIgnoreCase(CORREO)).thenReturn(Optional.of(camila));

        assertThat(service.solicitar(new RecuperacionSolicitudRequest(CORREO)).codigo()).isNull();
    }

    @Test
    void sinModoDemoElCodigoNoViajaEnLaRespuesta() {
        RecuperacionService sinDemo = new RecuperacionService(usuarioRepository, encoder, false, 10, reloj);
        when(usuarioRepository.findByCorreoIgnoreCase(CORREO)).thenReturn(Optional.of(camila));

        RecuperacionResponse r = sinDemo.solicitar(new RecuperacionSolicitudRequest(CORREO));
        assertThat(r.codigo()).isNull();
        assertThat(r.expiraEn()).isNotNull();
    }

    @Test
    void alTercerErrorElCodigoSeAnula() {
        when(usuarioRepository.findByCorreoIgnoreCase(CORREO)).thenReturn(Optional.of(camila));
        String codigo = service.solicitar(new RecuperacionSolicitudRequest(CORREO)).codigo();
        String malo = codigo.equals("000000") ? "111111" : "000000";

        assertThatThrownBy(() -> service.verificar(new RecuperacionVerificarRequest(CORREO, malo)))
                .hasMessageContaining("Te quedan 2 intentos");
        assertThatThrownBy(() -> service.verificar(new RecuperacionVerificarRequest(CORREO, malo)))
                .hasMessageContaining("Te queda 1 intento");
        assertThatThrownBy(() -> service.verificar(new RecuperacionVerificarRequest(CORREO, malo)))
                .hasMessageContaining("Superaste los intentos permitidos");
        assertThatThrownBy(() -> service.verificar(new RecuperacionVerificarRequest(CORREO, codigo)))
                .hasMessageContaining("No hay un código vigente");
    }

    @Test
    void elCodigoVenceALosDiezMinutos() {
        when(usuarioRepository.findByCorreoIgnoreCase(CORREO)).thenReturn(Optional.of(camila));
        String codigo = service.solicitar(new RecuperacionSolicitudRequest(CORREO)).codigo();

        reloj.avanzar(Duration.ofMinutes(11));

        assertThatThrownBy(() -> service.verificar(new RecuperacionVerificarRequest(CORREO, codigo)))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    void laClaveNuevaNoPuedeContenerElNombreDeUsuario() {
        when(usuarioRepository.findByCorreoIgnoreCase(CORREO)).thenReturn(Optional.of(camila));
        when(usuarioRepository.findById(3L)).thenReturn(Optional.of(camila));
        String codigo = service.solicitar(new RecuperacionSolicitudRequest(CORREO)).codigo();

        assertThatThrownBy(() -> service.restablecer(
                new RecuperacionRestablecerRequest(CORREO, codigo, "Camila.Diaz1!")))
                .hasMessageContaining("no puede contener el nombre de usuario");
    }

    @Test
    void siLaCuentaSeEliminoAntesDeRestablecerResponde404() {
        when(usuarioRepository.findByCorreoIgnoreCase(CORREO)).thenReturn(Optional.of(camila));
        when(usuarioRepository.findById(3L)).thenReturn(Optional.empty());
        String codigo = service.solicitar(new RecuperacionSolicitudRequest(CORREO)).codigo();

        assertThatThrownBy(() -> service.restablecer(new RecuperacionRestablecerRequest(CORREO, codigo, "Nueva#Clave9")))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void elConstructorDeSpringUsaElRelojDelSistema() {
        RecuperacionService conReloj = new RecuperacionService(usuarioRepository, encoder, false, 10);
        Instant antes = Instant.now();

        RecuperacionResponse r = conReloj.solicitar(new RecuperacionSolicitudRequest("nadie@agora.cl"));

        assertThat(r.codigo()).isNull();
        assertThat(r.expiraEn()).isBetween(antes.plus(Duration.ofMinutes(10)), Instant.now().plus(Duration.ofMinutes(10)));
    }

    @Test
    void unCodigoNuloCuentaComoUnIntentoFallido() {
        when(usuarioRepository.findByCorreoIgnoreCase(CORREO)).thenReturn(Optional.of(camila));
        service.solicitar(new RecuperacionSolicitudRequest(CORREO));

        assertThatThrownBy(() -> service.verificar(new RecuperacionVerificarRequest(CORREO, null)))
                .hasMessage("El código no es correcto. Te quedan 2 intentos");
    }

    @Test
    void siLaLimpiezaLiberaEspacioNoSeDescartaNingunCorreo() {
        for (int i = 0; i < RecuperacionService.MAX_CORREOS; i++) {
            service.solicitar(new RecuperacionSolicitudRequest("azar" + i + "@prueba.cl"));
        }

        reloj.avanzar(Duration.ofMinutes(61));
        when(usuarioRepository.findByCorreoIgnoreCase(CORREO)).thenReturn(Optional.of(camila));
        service.solicitar(new RecuperacionSolicitudRequest(CORREO));

        assertThat(service.correosEnMemoria()).isEqualTo(1);
    }

    @Test
    void laLimpiezaConservaLosFallosDeLaUltimaHora() {
        when(usuarioRepository.findByCorreoIgnoreCase(CORREO)).thenReturn(Optional.of(camila));
        String codigo = service.solicitar(new RecuperacionSolicitudRequest(CORREO)).codigo();
        reloj.avanzar(Duration.ofMinutes(5));
        fallar(1, codigo);

        // El pedido ya salió de la ventana, pero el fallo de hace 56 minutos todavía cuenta
        reloj.avanzar(Duration.ofMinutes(56));
        service.limpiar();
        assertThat(service.correosEnMemoria()).isEqualTo(1);

        reloj.avanzar(Duration.ofMinutes(5));
        service.limpiar();
        assertThat(service.correosEnMemoria()).isZero();
    }

    @Test
    void unCodigoAnuladoSaleDeMemoriaPasadaLaHora() {
        when(usuarioRepository.findByCorreoIgnoreCase(CORREO)).thenReturn(Optional.of(camila));
        fallar(3, service.solicitar(new RecuperacionSolicitudRequest(CORREO)).codigo());

        reloj.avanzar(Duration.ofMinutes(61));
        service.limpiar();

        assertThat(service.correosEnMemoria()).isZero();
    }

    @Test
    void laLimpiezaNoBorraUnCodigoQueSigueVigente() {
        RecuperacionService largo = new RecuperacionService(usuarioRepository, encoder, true, 120, reloj);
        when(usuarioRepository.findByCorreoIgnoreCase(CORREO)).thenReturn(Optional.of(camila));
        String codigo = largo.solicitar(new RecuperacionSolicitudRequest(CORREO)).codigo();

        reloj.avanzar(Duration.ofMinutes(61));
        largo.limpiar();

        assertThat(largo.correosEnMemoria()).isEqualTo(1);
        assertThat(largo.verificar(new RecuperacionVerificarRequest(CORREO, codigo)).mensaje()).startsWith("Código verificado");
    }

    /** Reloj que la prueba puede adelantar para simular el vencimiento. */
    private static final class RelojAjustable extends Clock {
        private Instant ahora;

        RelojAjustable(Instant inicio) {
            this.ahora = inicio;
        }

        void avanzar(Duration duracion) {
            ahora = ahora.plus(duracion);
        }

        @Override
        public ZoneOffset getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(java.time.ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return ahora;
        }
    }
}
