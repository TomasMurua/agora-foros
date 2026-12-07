package cl.agora.usuarios.service;

import cl.agora.usuarios.dto.MensajeResponse;
import cl.agora.usuarios.dto.RecuperacionResponse;
import cl.agora.usuarios.dto.RecuperacionRestablecerRequest;
import cl.agora.usuarios.dto.RecuperacionSolicitudRequest;
import cl.agora.usuarios.dto.RecuperacionVerificarRequest;
import cl.agora.usuarios.exception.ApiException;
import cl.agora.usuarios.model.Usuario;
import cl.agora.usuarios.repository.UsuarioRepository;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Recuperación de contraseña en tres pasos: pedir un código, verificarlo y elegir la clave nueva.
 *
 * Los códigos viven en memoria (vencen a los 10 minutos y admiten 3 intentos), así que se pierden
 * si el servicio se reinicia y no se comparten entre réplicas. El proyecto no tiene servidor de
 * correo: con app.recuperacion.mostrar-codigo=true el código vuelve en la respuesta para la demo.
 */
@Slf4j
@Service
public class RecuperacionService {

    static final int INTENTOS_MAXIMOS = 3;
    static final String MENSAJE_SOLICITUD =
            "Si el correo está registrado, enviamos un código de 6 dígitos que vence en %d minutos";

    private final UsuarioRepository usuarioRepository;
    private final PasswordEncoder passwordEncoder;
    private final boolean mostrarCodigo;
    private final long minutosVigencia;
    private final Clock reloj;
    private final SecureRandom azar = new SecureRandom();
    private final Map<String, Solicitud> solicitudes = new ConcurrentHashMap<>();

    @Autowired
    public RecuperacionService(UsuarioRepository usuarioRepository, PasswordEncoder passwordEncoder,
                               @Value("${app.recuperacion.mostrar-codigo:false}") boolean mostrarCodigo,
                               @Value("${app.recuperacion.minutos:10}") long minutosVigencia) {
        this(usuarioRepository, passwordEncoder, mostrarCodigo, minutosVigencia, Clock.systemUTC());
    }

    RecuperacionService(UsuarioRepository usuarioRepository, PasswordEncoder passwordEncoder,
                        boolean mostrarCodigo, long minutosVigencia, Clock reloj) {
        this.usuarioRepository = usuarioRepository;
        this.passwordEncoder = passwordEncoder;
        this.mostrarCodigo = mostrarCodigo;
        this.minutosVigencia = minutosVigencia;
        this.reloj = reloj;
    }

    /**
     * Genera un código para la cuenta del correo. Responde lo mismo exista o no la cuenta, para no
     * revelar qué correos están registrados; una cuenta bloqueada tampoco recibe código.
     */
    @Transactional(readOnly = true)
    public RecuperacionResponse solicitar(RecuperacionSolicitudRequest req) {
        String correo = normalizar(req.correo());
        String mensaje = MENSAJE_SOLICITUD.formatted(minutosVigencia);
        Optional<Usuario> usuario = usuarioRepository.findByCorreoIgnoreCase(correo)
                .filter(u -> Boolean.TRUE.equals(u.getActivo()));
        if (usuario.isEmpty()) {
            log.info("Recuperación pedida para un correo sin cuenta activa");
            return new RecuperacionResponse(mensaje, null, null);
        }
        String codigo = "%06d".formatted(azar.nextInt(1_000_000));
        Instant expira = Instant.now(reloj).plus(minutosVigencia, ChronoUnit.MINUTES);
        solicitudes.put(correo, new Solicitud(usuario.get().getId(), codigo, expira));
        log.info("Código de recuperación generado para el usuario {}", usuario.get().getNombreUsuario());
        return new RecuperacionResponse(mensaje, mostrarCodigo ? codigo : null, expira);
    }

    /** Revisa el código sin consumirlo. Al tercer error la solicitud se anula. */
    public MensajeResponse verificar(RecuperacionVerificarRequest req) {
        validarCodigo(normalizar(req.correo()), req.codigo());
        return new MensajeResponse("Código verificado. Ahora elige tu nueva contraseña");
    }

    /** Cambia la contraseña con un código válido y lo deja usado. */
    @Transactional
    public MensajeResponse restablecer(RecuperacionRestablecerRequest req) {
        String correo = normalizar(req.correo());
        Solicitud solicitud = validarCodigo(correo, req.codigo());
        Usuario usuario = usuarioRepository.findById(solicitud.usuarioId())
                .orElseThrow(() -> {
                    solicitudes.remove(correo);
                    return ApiException.noEncontrado("La cuenta ya no existe");
                });
        if (req.password().toLowerCase(Locale.ROOT).contains(usuario.getNombreUsuario().toLowerCase(Locale.ROOT))) {
            throw ApiException.solicitudInvalida("La contraseña no puede contener el nombre de usuario");
        }
        usuario.setPasswordHash(passwordEncoder.encode(req.password()));
        solicitudes.remove(correo);
        log.info("Contraseña restablecida para el usuario {}", usuario.getNombreUsuario());
        return new MensajeResponse("Tu contraseña cambió. Ya puedes iniciar sesión");
    }

    private Solicitud validarCodigo(String correo, String codigo) {
        Solicitud solicitud = solicitudes.get(correo);
        if (solicitud == null) {
            throw ApiException.solicitudInvalida("No hay un código vigente para ese correo. Solicita uno nuevo");
        }
        if (Instant.now(reloj).isAfter(solicitud.expira())) {
            solicitudes.remove(correo);
            throw ApiException.solicitudInvalida("El código venció. Solicita uno nuevo");
        }
        if (!solicitud.codigo().equals(codigo)) {
            int intentos = solicitud.fallar();
            if (intentos >= INTENTOS_MAXIMOS) {
                solicitudes.remove(correo);
                throw ApiException.solicitudInvalida("Superaste los 3 intentos. Solicita un código nuevo");
            }
            int quedan = INTENTOS_MAXIMOS - intentos;
            throw ApiException.solicitudInvalida("El código no es correcto. "
                    + (quedan == 1 ? "Te queda 1 intento" : "Te quedan " + quedan + " intentos"));
        }
        return solicitud;
    }

    private static String normalizar(String correo) {
        return correo.trim().toLowerCase(Locale.ROOT);
    }

    /** Código pendiente de una cuenta. Los intentos fallidos se cuentan aquí. */
    private static final class Solicitud {
        private final Long usuarioId;
        private final String codigo;
        private final Instant expira;
        private int intentos;

        Solicitud(Long usuarioId, String codigo, Instant expira) {
            this.usuarioId = usuarioId;
            this.codigo = codigo;
            this.expira = expira;
        }

        Long usuarioId() {
            return usuarioId;
        }

        String codigo() {
            return codigo;
        }

        Instant expira() {
            return expira;
        }

        synchronized int fallar() {
            return ++intentos;
        }
    }
}
