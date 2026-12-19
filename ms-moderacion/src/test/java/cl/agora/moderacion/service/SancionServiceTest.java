package cl.agora.moderacion.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import cl.agora.moderacion.client.ContenidoForo;
import cl.agora.moderacion.client.ForoClient;
import cl.agora.moderacion.dto.SancionActualizarRequest;
import cl.agora.moderacion.dto.SancionRequest;
import cl.agora.moderacion.dto.SancionResponse;
import cl.agora.moderacion.exception.ApiException;
import cl.agora.moderacion.model.EstadoReporte;
import cl.agora.moderacion.model.Gravedad;
import cl.agora.moderacion.model.Norma;
import cl.agora.moderacion.model.Reporte;
import cl.agora.moderacion.model.Sancion;
import cl.agora.moderacion.model.TipoAccion;
import cl.agora.moderacion.model.TipoContenido;
import cl.agora.moderacion.repository.NormaRepository;
import cl.agora.moderacion.repository.ReporteRepository;
import cl.agora.moderacion.repository.SancionRepository;
import cl.agora.moderacion.security.UsuarioActual;
import cl.agora.moderacion.strategy.AccionModeracionFactory;
import cl.agora.moderacion.strategy.BanearComentarioStrategy;
import cl.agora.moderacion.strategy.BanearTemaStrategy;
import cl.agora.moderacion.strategy.RestaurarComentarioStrategy;
import cl.agora.moderacion.strategy.RestaurarTemaStrategy;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

@ExtendWith(MockitoExtension.class)
class SancionServiceTest {

    @Mock
    private SancionRepository sancionRepository;
    @Mock
    private ReporteRepository reporteRepository;
    @Mock
    private NormaRepository normaRepository;
    @Mock
    private ForoClient foroClient;

    private SancionService sancionService;

    private final UsuarioActual moderador = new UsuarioActual(2L, "moderador", "MODERADOR");
    private final UsuarioActual camila = new UsuarioActual(3L, "camila.diaz", "USUARIO");
    private final UsuarioActual admin = new UsuarioActual(1L, "admin", "ADMIN");
    private static final String TOKEN = "Bearer token-del-moderador";

    @BeforeEach
    void setUp() {
        NormaService normaService = new NormaService(normaRepository, reporteRepository, sancionRepository);
        ReporteService reporteService = new ReporteService(reporteRepository, sancionRepository, normaService, foroClient);
        AccionModeracionFactory factory = new AccionModeracionFactory(List.of(
                new BanearTemaStrategy(foroClient), new RestaurarTemaStrategy(foroClient),
                new BanearComentarioStrategy(foroClient), new RestaurarComentarioStrategy(foroClient)));
        sancionService = new SancionService(sancionRepository, reporteRepository, normaService, reporteService, factory);
    }

    @Test
    void banearUnTemaLlamaAMsForoConElTokenYResuelveLosReportesPendientes() {
        when(normaRepository.findById(2L)).thenReturn(Optional.of(norma(2L, "N2", true)));
        when(sancionRepository.saveAndFlush(any(Sancion.class))).thenAnswer(inv -> {
            Sancion s = inv.getArgument(0);
            s.setId(10L);
            return s;
        });
        Reporte pendiente = reporte(1L, TipoContenido.TEMA, 2L);
        when(reporteRepository.findByTipoContenidoAndContenidoIdAndEstado(TipoContenido.TEMA, 2L, EstadoReporte.PENDIENTE))
                .thenReturn(List.of(pendiente));
        when(foroClient.cambiarBaneo(TipoContenido.TEMA, 2L, true, TOKEN))
                .thenReturn(new ContenidoForo(TipoContenido.TEMA, 2L, "matias.soto", "Busco grupo", true));

        SancionResponse r = sancionService.registrar(
                new SancionRequest(TipoContenido.TEMA, 2L, TipoAccion.BANEAR, 2L, "Publicidad de un servidor", null),
                moderador, TOKEN);

        assertThat(r.id()).isEqualTo(10L);
        assertThat(r.moderador()).isEqualTo("moderador");
        assertThat(r.resultado()).contains("baneado");
        assertThat(pendiente.getEstado()).isEqualTo(EstadoReporte.RESUELTO);
        assertThat(pendiente.getResueltoPor()).isEqualTo("moderador");
        verify(foroClient).cambiarBaneo(TipoContenido.TEMA, 2L, true, TOKEN);
    }

    @Test
    void banearSinNormaDevuelve400YNoLlamaAMsForo() {
        assertThatThrownBy(() -> sancionService.registrar(
                new SancionRequest(TipoContenido.COMENTARIO, 3L, TipoAccion.BANEAR, null, "Comentario ofensivo", null),
                moderador, TOKEN))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.BAD_REQUEST);
        verify(foroClient, never()).cambiarBaneo(any(), anyLong(), anyBoolean(), any());
        verify(sancionRepository, never()).saveAndFlush(any());
    }

    @Test
    void restaurarNoExigeNorma() {
        when(sancionRepository.saveAndFlush(any(Sancion.class))).thenAnswer(inv -> inv.getArgument(0));
        when(foroClient.cambiarBaneo(TipoContenido.COMENTARIO, 4L, false, TOKEN))
                .thenReturn(new ContenidoForo(TipoContenido.COMENTARIO, 4L, "matias.soto", "Series", false));

        SancionResponse r = sancionService.registrar(
                new SancionRequest(TipoContenido.COMENTARIO, 4L, TipoAccion.RESTAURAR, null, "Apelación aceptada", null),
                moderador, TOKEN);

        assertThat(r.accion()).isEqualTo(TipoAccion.RESTAURAR);
        assertThat(r.normaId()).isNull();
    }

    @Test
    void unUsuarioNoPuedeSancionar() {
        assertThatThrownBy(() -> sancionService.registrar(
                new SancionRequest(TipoContenido.TEMA, 2L, TipoAccion.BANEAR, 2L, "No me gusta este tema", null),
                camila, TOKEN))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.FORBIDDEN);
    }

    @Test
    void unaNormaDesactivadaNoSirveParaBanear() {
        when(normaRepository.findById(9L)).thenReturn(Optional.of(norma(9L, "N9", false)));

        assertThatThrownBy(() -> sancionService.registrar(
                new SancionRequest(TipoContenido.TEMA, 2L, TipoAccion.BANEAR, 9L, "Norma antigua del foro", null),
                moderador, TOKEN))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.CONFLICT);
    }

    @Test
    void elReporteIndicadoDebeSerDelMismoContenido() {
        when(normaRepository.findById(1L)).thenReturn(Optional.of(norma(1L, "N1", true)));
        when(reporteRepository.findById(5L)).thenReturn(Optional.of(reporte(5L, TipoContenido.COMENTARIO, 3L)));

        assertThatThrownBy(() -> sancionService.registrar(
                new SancionRequest(TipoContenido.TEMA, 2L, TipoAccion.BANEAR, 1L, "Contenido ofensivo", 5L),
                moderador, TOKEN))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    void siMsForoRechazaLaAccionLaExcepcionLlegaAlControlador() {
        when(normaRepository.findById(2L)).thenReturn(Optional.of(norma(2L, "N2", true)));
        when(sancionRepository.saveAndFlush(any(Sancion.class))).thenAnswer(inv -> inv.getArgument(0));
        when(foroClient.cambiarBaneo(TipoContenido.TEMA, 99L, true, TOKEN))
                .thenThrow(ApiException.noEncontrado("No existe el tema con id 99 en el foro"));

        assertThatThrownBy(() -> sancionService.registrar(
                new SancionRequest(TipoContenido.TEMA, 99L, TipoAccion.BANEAR, 2L, "Tema que no existe", null),
                moderador, TOKEN))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void restaurarConReporteCierraSoloEseReporte() {
        Reporte apelacion = reporte(6L, TipoContenido.TEMA, 7L);
        when(reporteRepository.findById(6L)).thenReturn(Optional.of(apelacion));
        when(sancionRepository.saveAndFlush(any(Sancion.class))).thenAnswer(inv -> {
            Sancion s = inv.getArgument(0);
            s.setId(11L);
            return s;
        });
        when(foroClient.cambiarBaneo(TipoContenido.TEMA, 7L, false, TOKEN))
                .thenReturn(new ContenidoForo(TipoContenido.TEMA, 7L, "matias.soto", "Vendo cuentas", false));

        SancionResponse r = sancionService.registrar(
                new SancionRequest(TipoContenido.TEMA, 7L, TipoAccion.RESTAURAR, null, "Apelación revisada y aceptada", 6L),
                moderador, TOKEN);

        assertThat(r.reporteId()).isEqualTo(6L);
        assertThat(r.resultado()).isEqualTo("Tema 7 de matias.soto (visible)");
        assertThat(apelacion.getEstado()).isEqualTo(EstadoReporte.RESUELTO);
        assertThat(apelacion.getObservacion()).isEqualTo("Sanción 11: RESTAURAR");
        verify(reporteRepository, never()).findByTipoContenidoAndContenidoIdAndEstado(any(), any(), any());
    }

    @Test
    void banearSinReportesPendientesSoloLlamaAMsForo() {
        when(normaRepository.findById(1L)).thenReturn(Optional.of(norma(1L, "N1", true)));
        when(sancionRepository.saveAndFlush(any(Sancion.class))).thenAnswer(inv -> inv.getArgument(0));
        when(reporteRepository.findByTipoContenidoAndContenidoIdAndEstado(
                TipoContenido.COMENTARIO, 3L, EstadoReporte.PENDIENTE)).thenReturn(List.of());
        when(foroClient.cambiarBaneo(TipoContenido.COMENTARIO, 3L, true, TOKEN))
                .thenReturn(new ContenidoForo(TipoContenido.COMENTARIO, 3L, "camila.diaz", "Insulto", true));

        SancionResponse r = sancionService.registrar(
                new SancionRequest(TipoContenido.COMENTARIO, 3L, TipoAccion.BANEAR, 1L, "Comentario con insultos", null),
                moderador, TOKEN);

        assertThat(r.norma()).isEqualTo("N1 Norma N1");
        assertThat(r.resultado()).isEqualTo("Comentario 3 de camila.diaz (baneado)");
    }

    @Test
    void elReporteIndicadoDebeSerDelMismoId() {
        when(normaRepository.findById(1L)).thenReturn(Optional.of(norma(1L, "N1", true)));
        when(reporteRepository.findById(5L)).thenReturn(Optional.of(reporte(5L, TipoContenido.TEMA, 3L)));

        assertThatThrownBy(() -> sancionService.registrar(
                new SancionRequest(TipoContenido.TEMA, 2L, TipoAccion.BANEAR, 1L, "Contenido ofensivo", 5L),
                moderador, TOKEN))
                .isInstanceOf(ApiException.class)
                .hasMessage("El reporte 5 es sobre otro contenido");
    }

    @Test
    void unReporteYaRevisadoNoSirveParaSancionar() {
        Reporte revisado = reporte(5L, TipoContenido.TEMA, 2L);
        revisado.setEstado(EstadoReporte.DESCARTADO);
        when(normaRepository.findById(1L)).thenReturn(Optional.of(norma(1L, "N1", true)));
        when(reporteRepository.findById(5L)).thenReturn(Optional.of(revisado));

        assertThatThrownBy(() -> sancionService.registrar(
                new SancionRequest(TipoContenido.TEMA, 2L, TipoAccion.BANEAR, 1L, "Contenido ofensivo", 5L),
                moderador, TOKEN))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.CONFLICT);
        verify(sancionRepository, never()).saveAndFlush(any());
    }

    @Test
    void listarDevuelveElHistorialFiltrado() {
        when(sancionRepository.buscar(TipoContenido.TEMA, 7L, TipoAccion.BANEAR))
                .thenReturn(List.of(sancion(TipoAccion.BANEAR, norma(1L, "N1", true))));

        List<SancionResponse> historial = sancionService.listar(TipoContenido.TEMA, 7L, TipoAccion.BANEAR);

        assertThat(historial).singleElement().satisfies(s -> {
            assertThat(s.normaId()).isEqualTo(1L);
            assertThat(s.reporteId()).isEqualTo(1L);
            assertThat(s.resultado()).isNull();
        });
    }

    @Test
    void obtenerUnaSancionQueNoExisteDevuelve404() {
        when(sancionRepository.findById(40L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> sancionService.obtener(40L))
                .isInstanceOf(ApiException.class)
                .hasMessage("No existe la sanción con id 40")
                .extracting("status").isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void obtenerDevuelveLaSancion() {
        when(sancionRepository.findById(12L)).thenReturn(Optional.of(sancion(TipoAccion.RESTAURAR, null)));

        SancionResponse s = sancionService.obtener(12L);

        assertThat(s.id()).isEqualTo(12L);
        assertThat(s.normaId()).isNull();
        assertThat(s.norma()).isNull();
    }

    @Test
    void elAdminCorrigeElMotivoYLaNorma() {
        Sancion sancion = sancion(TipoAccion.BANEAR, norma(1L, "N1", true));
        when(sancionRepository.findById(12L)).thenReturn(Optional.of(sancion));
        when(normaRepository.findById(3L)).thenReturn(Optional.of(norma(3L, "N3", false)));

        SancionResponse s = sancionService.actualizar(12L,
                new SancionActualizarRequest("  Publicidad de otro foro  ", 3L), admin);

        assertThat(s.motivo()).isEqualTo("Publicidad de otro foro");
        assertThat(s.normaId()).isEqualTo(3L);
    }

    @Test
    void unBaneoNoSeQuedaSinNorma() {
        when(sancionRepository.findById(12L)).thenReturn(Optional.of(sancion(TipoAccion.BANEAR, norma(1L, "N1", true))));

        assertThatThrownBy(() -> sancionService.actualizar(12L,
                new SancionActualizarRequest("Motivo corregido del baneo", null), admin))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    void unaRestauracionPuedeQuedarSinNorma() {
        Sancion sancion = sancion(TipoAccion.RESTAURAR, norma(1L, "N1", true));
        when(sancionRepository.findById(12L)).thenReturn(Optional.of(sancion));

        SancionResponse s = sancionService.actualizar(12L,
                new SancionActualizarRequest("Apelación aceptada por el equipo", null), admin);

        assertThat(s.normaId()).isNull();
        assertThat(sancion.getNorma()).isNull();
    }

    @Test
    void soloElAdminCorrigeSanciones() {
        assertThatThrownBy(() -> sancionService.actualizar(12L,
                new SancionActualizarRequest("Motivo corregido del baneo", 1L), moderador))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.FORBIDDEN);
        verify(sancionRepository, never()).findById(any());
    }

    @Test
    void elAdminEliminaUnaSancionDelHistorial() {
        Sancion sancion = sancion(TipoAccion.BANEAR, norma(1L, "N1", true));
        when(sancionRepository.findById(12L)).thenReturn(Optional.of(sancion));

        sancionService.eliminar(12L, admin);

        verify(sancionRepository).delete(sancion);
    }

    @Test
    void soloElAdminEliminaSanciones() {
        assertThatThrownBy(() -> sancionService.eliminar(12L, moderador))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.FORBIDDEN);
        verify(sancionRepository, never()).delete(any());
    }

    private static Sancion sancion(TipoAccion accion, Norma norma) {
        Sancion s = new Sancion();
        s.setId(12L);
        s.setTipoContenido(TipoContenido.TEMA);
        s.setContenidoId(7L);
        s.setAccion(accion);
        s.setNorma(norma);
        s.setMotivo("Venta de cuentas");
        s.setModeradorId(2L);
        s.setModerador("moderador");
        s.setReporte(norma == null ? null : reporte(1L, TipoContenido.TEMA, 7L));
        return s;
    }

    private static Norma norma(Long id, String codigo, boolean activa) {
        Norma n = new Norma();
        n.setId(id);
        n.setCodigo(codigo);
        n.setTitulo("Norma " + codigo);
        n.setDescripcion("Descripción de la norma " + codigo);
        n.setGravedad(Gravedad.MEDIA);
        n.setActiva(activa);
        return n;
    }

    private static Reporte reporte(Long id, TipoContenido tipo, Long contenidoId) {
        Reporte r = new Reporte();
        r.setId(id);
        r.setTipoContenido(tipo);
        r.setContenidoId(contenidoId);
        r.setNorma(norma(1L, "N1", true));
        r.setMotivo("Motivo del reporte");
        r.setUsuarioId(3L);
        r.setReportadoPor("camila.diaz");
        r.setEstado(EstadoReporte.PENDIENTE);
        return r;
    }
}
