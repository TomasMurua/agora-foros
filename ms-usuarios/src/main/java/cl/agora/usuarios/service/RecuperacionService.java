package cl.agora.usuarios.service;

import cl.agora.usuarios.dto.MensajeResponse;
import cl.agora.usuarios.dto.RecuperacionResponse;
import cl.agora.usuarios.dto.RecuperacionRestablecerRequest;
import cl.agora.usuarios.dto.RecuperacionSolicitudRequest;
import cl.agora.usuarios.dto.RecuperacionVerificarRequest;
import cl.agora.usuarios.exception.ApiException;
import cl.agora.usuarios.model.Usuario;
import cl.agora.usuarios.repository.UsuarioRepository;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Recuperación de contraseña en tres pasos: pedir un código, verificarlo y elegir la clave nueva.
 *
 * Límites contra fuerza bruta, por correo y dentro de una ventana de una hora: 5 códigos pedidos y
 * 5 intentos fallidos en total (pedir un código nuevo no reinicia los fallos). Cada código vence a
 * los 10 minutos y se anula al tercer error.
 *
 * Un correo sin cuenta recibe un código señuelo que nadie conoce: pasa por los mismos límites y los
 * mismos mensajes que uno real, así que ni pedir ni verificar un código revelan qué correos están
 * registrados. (El registro de usuarios sí lo revela, porque responde 409 si el correo ya existe.)
 *
 * Los códigos viven en memoria: se pierden si el servicio se reinicia y no se comparten entre
 * réplicas. El proyecto no tiene servidor de correo; con app.recuperacion.mostrar-codigo=true el
 * código vuelve en la respuesta. Ese modo es solo para una demostración: con él cualquiera podría
 * cambiar la clave de una cuenta conociendo su correo. En el servidor público (deploy/) viene apagado y
 * se enciende solo mientras dura una demo.
 */
@Slf4j
@Service
public class RecuperacionService {

    static final int INTENTOS_POR_CODIGO = 3;
    static final int CODIGOS_POR_VENTANA = 5;
    static final int FALLOS_POR_VENTANA = 5;
    static final Duration VENTANA = Duration.ofHours(1);
    static final String MENSAJE_SOLICITUD =
            "Si el correo está registrado, enviamos un código de 6 dígitos que vence en %d minutos";
    static final String MENSAJE_LIMITE =
            "Hubo demasiados intentos con este correo. Espera una hora antes de volver a intentarlo";
    /**
     * Tope de correos en memoria, para que un script con correos al azar no la llene. Al llegar al
     * tope se descartan los correos sin cuenta (sus límites no protegen ninguna clave), no los de
     * cuentas reales, así nadie puede borrar los fallos de una cuenta ni bloquear a los demás.
     */
    static final int MAX_CORREOS = 10_000;

    private final UsuarioRepository usuarioRepository;
    private final PasswordEncoder passwordEncoder;
    private final boolean mostrarCodigo;
    private final long minutosVigencia;
    private final Clock reloj;
    private final SecureRandom azar = new SecureRandom();
    private final Map<String, Registro> registros = new ConcurrentHashMap<>();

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
        if (mostrarCodigo) {
            log.warn("Recuperación de contraseña en modo demo: el código viaja en la respuesta. No usar en un servidor público");
        }
    }

    /**
     * Genera un código para la cuenta del correo. Responde lo mismo exista o no la cuenta (incluido
     * el vencimiento); una cuenta bloqueada tampoco recibe código.
     */
    @Transactional(readOnly = true)
    public RecuperacionResponse solicitar(RecuperacionSolicitudRequest req) {
        String correo = normalizar(req.correo());
        Instant ahora = Instant.now(reloj);
        Instant expira = ahora.plus(minutosVigencia, ChronoUnit.MINUTES);
        String codigo = "%06d".formatted(azar.nextInt(1_000_000));
        Optional<Usuario> usuario = usuarioRepository.findByCorreoIgnoreCase(correo)
                .filter(u -> Boolean.TRUE.equals(u.getActivo()));
        Long usuarioId = usuario.map(Usuario::getId).orElse(null);
        if (!registros.containsKey(correo) && registros.size() >= MAX_CORREOS) {
            limpiar();
            if (registros.size() >= MAX_CORREOS) {
                descartarCorreosSinCuenta();
            }
        }

        // compute bloquea la entrada del correo: la limpieza no puede sacarla a medio actualizar.
        registros.compute(correo, (c, actual) -> {
            Registro registro = actual == null ? new Registro() : actual;
            registro.descartarAntiguos(ahora);
            if (registro.pedidos.size() >= CODIGOS_POR_VENTANA || registro.fallos >= FALLOS_POR_VENTANA) {
                log.warn("Recuperación bloqueada por exceso de intentos para un correo");
                throw ApiException.demasiadasSolicitudes(MENSAJE_LIMITE);
            }
            registro.pedidos.addLast(ahora);
            // Sin cuenta activa queda un código señuelo (usuarioId null) que nunca sirve.
            registro.codigo = new Codigo(usuarioId, codigo, expira);
            registro.cuentaReal |= usuarioId != null;
            return registro;
        });
        String mensaje = MENSAJE_SOLICITUD.formatted(minutosVigencia);
        if (usuario.isEmpty()) {
            log.info("Recuperación pedida para un correo sin cuenta activa");
            return new RecuperacionResponse(mensaje, null, expira);
        }
        log.info("Código de recuperación generado para el usuario {}", usuario.get().getNombreUsuario());
        return new RecuperacionResponse(mensaje, mostrarCodigo ? codigo : null, expira);
    }

    /** Revisa el código sin consumirlo. */
    public MensajeResponse verificar(RecuperacionVerificarRequest req) {
        validarCodigo(normalizar(req.correo()), req.codigo());
        return new MensajeResponse("Código verificado. Ahora elige tu nueva contraseña");
    }

    /** Cambia la contraseña con un código válido y lo deja usado. */
    @Transactional
    public MensajeResponse restablecer(RecuperacionRestablecerRequest req) {
        String correo = normalizar(req.correo());
        Codigo codigo = validarCodigo(correo, req.codigo());
        Usuario usuario = usuarioRepository.findById(codigo.usuarioId())
                .orElseThrow(() -> {
                    anular(correo);
                    return ApiException.noEncontrado("La cuenta ya no existe");
                });
        if (req.password().toLowerCase(Locale.ROOT).contains(usuario.getNombreUsuario().toLowerCase(Locale.ROOT))) {
            throw ApiException.solicitudInvalida("La contraseña no puede contener el nombre de usuario");
        }
        usuario.setPasswordHash(passwordEncoder.encode(req.password()));
        anular(correo);
        log.info("Contraseña restablecida para el usuario {}", usuario.getNombreUsuario());
        return new MensajeResponse("Tu contraseña cambió. Ya puedes iniciar sesión");
    }

    /**
     * Compara el código y cuenta el error de forma atómica: computeIfPresent bloquea la entrada del
     * correo mientras tanto. Lo que cambia en el registro antes de una excepción queda guardado.
     */
    private Codigo validarCodigo(String correo, String intento) {
        Instant ahora = Instant.now(reloj);
        Codigo[] valido = new Codigo[1];
        registros.computeIfPresent(correo, (c, registro) -> {
            valido[0] = revisar(registro, intento, ahora);
            return registro;
        });
        if (valido[0] == null) {
            throw sinCodigo();
        }
        return valido[0];
    }

    private static Codigo revisar(Registro registro, String intento, Instant ahora) {
        registro.descartarAntiguos(ahora);
        if (registro.fallos >= FALLOS_POR_VENTANA) {
            registro.codigo = null;
            throw ApiException.demasiadasSolicitudes(MENSAJE_LIMITE);
        }
        Codigo codigo = registro.codigo;
        if (codigo == null) {
            throw sinCodigo();
        }
        if (ahora.isAfter(codigo.expira())) {
            registro.codigo = null;
            throw ApiException.solicitudInvalida("El código venció. Solicita uno nuevo");
        }
        // El señuelo de un correo sin cuenta falla igual que un código equivocado.
        boolean correcto = iguales(codigo.valor(), intento) && codigo.usuarioId() != null;
        if (!correcto) {
            registro.fallar(ahora);
            codigo.intentos++;
            if (codigo.intentos >= INTENTOS_POR_CODIGO || registro.fallos >= FALLOS_POR_VENTANA) {
                registro.codigo = null;
                throw ApiException.solicitudInvalida("Superaste los intentos permitidos. Solicita un código nuevo");
            }
            int quedan = INTENTOS_POR_CODIGO - codigo.intentos;
            throw ApiException.solicitudInvalida("El código no es correcto. "
                    + (quedan == 1 ? "Te queda 1 intento" : "Te quedan " + quedan + " intentos"));
        }
        return codigo;
    }

    private void anular(String correo) {
        registros.computeIfPresent(correo, (c, registro) -> {
            registro.codigo = null;
            return registro;
        });
    }

    /** Cada 10 minutos saca de memoria los correos sin código vigente ni actividad en la última hora. */
    @Scheduled(fixedDelay = 600_000)
    void limpiar() {
        Instant ahora = Instant.now(reloj);
        for (String correo : registros.keySet()) {
            registros.computeIfPresent(correo, (c, r) -> r.inactivo(ahora) ? null : r);
        }
    }

    private void descartarCorreosSinCuenta() {
        log.warn("Recuperación: se llegó al tope de {} correos en memoria; se descartan los que no tienen cuenta", MAX_CORREOS);
        for (String correo : registros.keySet()) {
            registros.computeIfPresent(correo, (c, r) -> r.cuentaReal ? r : null);
        }
    }

    int correosEnMemoria() {
        return registros.size();
    }

    private static ApiException sinCodigo() {
        return ApiException.solicitudInvalida("No hay un código vigente para ese correo. Solicita uno nuevo");
    }

    /** Comparación en tiempo constante, para no dar pistas por lo que tarda la respuesta. */
    private static boolean iguales(String esperado, String recibido) {
        return MessageDigest.isEqual(esperado.getBytes(StandardCharsets.UTF_8),
                (recibido == null ? "" : recibido).getBytes(StandardCharsets.UTF_8));
    }

    private static String normalizar(String correo) {
        return correo.trim().toLowerCase(Locale.ROOT);
    }

    /** Código vigente de una cuenta y sus intentos fallidos. */
    private static final class Codigo {
        private final Long usuarioId;
        private final String valor;
        private final Instant expira;
        private int intentos;

        Codigo(Long usuarioId, String valor, Instant expira) {
            this.usuarioId = usuarioId;
            this.valor = valor;
            this.expira = expira;
        }

        Long usuarioId() {
            return usuarioId;
        }

        String valor() {
            return valor;
        }

        Instant expira() {
            return expira;
        }
    }

    /**
     * Actividad de un correo dentro de la ventana de una hora: cuándo pidió códigos y cuántos
     * intentos fallidos lleva, sumando todos sus códigos.
     */
    private static final class Registro {
        private final Deque<Instant> pedidos = new ArrayDeque<>();
        private Instant inicioFallos;
        private int fallos;
        private Codigo codigo;
        /** true si alguna vez se pidió un código para una cuenta real con este correo. */
        private boolean cuentaReal;

        void descartarAntiguos(Instant ahora) {
            Instant limite = ahora.minus(VENTANA);
            while (!pedidos.isEmpty() && pedidos.peekFirst().isBefore(limite)) {
                pedidos.removeFirst();
            }
            if (inicioFallos != null && inicioFallos.isBefore(limite)) {
                inicioFallos = null;
                fallos = 0;
            }
        }

        boolean inactivo(Instant ahora) {
            descartarAntiguos(ahora);
            return pedidos.isEmpty() && fallos == 0 && (codigo == null || ahora.isAfter(codigo.expira()));
        }

        void fallar(Instant ahora) {
            if (inicioFallos == null) {
                inicioFallos = ahora;
            }
            fallos++;
        }
    }
}
