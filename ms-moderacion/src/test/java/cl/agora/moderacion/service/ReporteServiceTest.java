package cl.agora.moderacion.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import cl.agora.moderacion.client.ContenidoForo;
import cl.agora.moderacion.client.ForoClient;
import cl.agora.moderacion.dto.ReporteCrearRequest;
import cl.agora.moderacion.dto.ReporteResolverRequest;
import cl.agora.moderacion.dto.ReporteResponse;
import cl.agora.moderacion.exception.ApiException;
import cl.agora.moderacion.model.EstadoReporte;
import cl.agora.moderacion.model.Gravedad;
import cl.agora.moderacion.model.Norma;
import cl.agora.moderacion.model.Reporte;
import cl.agora.moderacion.model.TipoContenido;
import cl.agora.moderacion.repository.NormaRepository;
import cl.agora.moderacion.repository.ReporteRepository;
import cl.agora.moderacion.repository.SancionRepository;
import cl.agora.moderacion.security.UsuarioActual;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

@ExtendWith(MockitoExtension.class)
class ReporteServiceTest {

    @Mock
    private ReporteRepository reporteRepository;
    @Mock
    private SancionRepository sancionRepository;
    @Mock
    private NormaRepository normaRepository;
    @Mock
    private ForoClient foroClient;

    private ReporteService reporteService;

    private final UsuarioActual camila = new UsuarioActual(3L, "camila.diaz", "USUARIO");
    private final UsuarioActual matias = new UsuarioActual(4L, "matias.soto", "USUARIO");
    private final UsuarioActual moderador = new UsuarioActual(2L, "moderador", "MODERADOR");

    @BeforeEach
    void setUp() {
        NormaService normaService = new NormaService(normaRepository, reporteRepository, sancionRepository);
        reporteService = new ReporteService(reporteRepository, sancionRepository, normaService, foroClient);
    }

    @Test
    void crearConfirmaQueElContenidoExisteYGuardaAlAutorDelToken() {
        when(normaRepository.findById(1L)).thenReturn(Optional.of(norma()));
        when(foroClient.obtener(TipoContenido.COMENTARIO, 3L, "Bearer t"))
                .thenReturn(new ContenidoForo(TipoContenido.COMENTARIO, 3L, "camila.diaz", "Me sumo", false));
        when(reporteRepository.save(any(Reporte.class))).thenAnswer(inv -> {
            Reporte r = inv.getArgument(0);
            r.setId(8L);
            return r;
        });

        ReporteResponse r = reporteService.crear(
                new ReporteCrearRequest(TipoContenido.COMENTARIO, 3L, 1L, "Lenguaje ofensivo en el comentario"),
                matias, "Bearer t");

        assertThat(r.reportadoPor()).isEqualTo("matias.soto");
        assertThat(r.estado()).isEqualTo(EstadoReporte.PENDIENTE);
    }

    @Test
    void noSePuedeReportarDosVecesLoMismoMientrasEstaPendiente() {
        when(normaRepository.findById(1L)).thenReturn(Optional.of(norma()));
        when(reporteRepository.existsByTipoContenidoAndContenidoIdAndUsuarioIdAndEstado(
                TipoContenido.TEMA, 2L, 3L, EstadoReporte.PENDIENTE)).thenReturn(true);

        assertThatThrownBy(() -> reporteService.crear(
                new ReporteCrearRequest(TipoContenido.TEMA, 2L, 1L, "Sigue siendo publicidad"), camila, "Bearer t"))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.CONFLICT);
        verify(reporteRepository, never()).save(any());
    }

    @Test
    void moderadorDescartaUnReportePendiente() {
        when(reporteRepository.findById(2L)).thenReturn(Optional.of(reporte(EstadoReporte.PENDIENTE)));

        ReporteResponse r = reporteService.resolver(2L,
                new ReporteResolverRequest(EstadoReporte.DESCARTADO, "El comentario cumple las normas"), moderador);

        assertThat(r.estado()).isEqualTo(EstadoReporte.DESCARTADO);
        assertThat(r.resueltoPor()).isEqualTo("moderador");
        assertThat(r.fechaResolucion()).isNotNull();
    }

    @Test
    void unReporteRevisadoNoSeVuelveAResolver() {
        when(reporteRepository.findById(3L)).thenReturn(Optional.of(reporte(EstadoReporte.RESUELTO)));

        assertThatThrownBy(() -> reporteService.resolver(3L,
                new ReporteResolverRequest(EstadoReporte.DESCARTADO, null), moderador))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.CONFLICT);
    }

    @Test
    void unUsuarioNoVeReportesAjenos() {
        when(reporteRepository.findById(2L)).thenReturn(Optional.of(reporte(EstadoReporte.PENDIENTE)));

        assertThatThrownBy(() -> reporteService.obtener(2L, camila))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(reporteService.obtener(2L, matias).id()).isEqualTo(2L);
    }

    @Test
    void elAutorRetiraSuReportePendiente() {
        Reporte reporte = reporte(EstadoReporte.PENDIENTE);
        when(reporteRepository.findById(2L)).thenReturn(Optional.of(reporte));

        reporteService.eliminar(2L, matias);

        verify(sancionRepository).desvincularReporte(2L);
        verify(reporteRepository).delete(reporte);
    }

    @Test
    void nadiePuedeReportarSuPropioContenido() {
        when(normaRepository.findById(1L)).thenReturn(Optional.of(norma()));
        when(foroClient.obtener(TipoContenido.TEMA, 1L, "Bearer t"))
                .thenReturn(new ContenidoForo(TipoContenido.TEMA, 1L, "camila.diaz", "Spring Boot o Quarkus", false));

        assertThatThrownBy(() -> reporteService.crear(
                new ReporteCrearRequest(TipoContenido.TEMA, 1L, 1L, "Me reporto a mí misma por error"), camila, "Bearer t"))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.BAD_REQUEST);
        verify(reporteRepository, never()).save(any());
    }

    @Test
    void listarAplicaLosFiltrosDeLaBandeja() {
        when(reporteRepository.buscar(EstadoReporte.PENDIENTE, TipoContenido.COMENTARIO, 3L))
                .thenReturn(List.of(reporte(EstadoReporte.PENDIENTE)));

        List<ReporteResponse> reportes = reporteService.listar(EstadoReporte.PENDIENTE, TipoContenido.COMENTARIO, 3L);

        assertThat(reportes).singleElement().satisfies(r -> {
            assertThat(r.norma()).isEqualTo("N1 Respeto entre usuarios");
            assertThat(r.normaId()).isEqualTo(1L);
        });
    }

    @Test
    void miosDevuelveLosReportesDelUsuarioDelToken() {
        when(reporteRepository.findByUsuarioIdOrderByFechaCreacionDesc(4L))
                .thenReturn(List.of(reporte(EstadoReporte.PENDIENTE)));

        assertThat(reporteService.mios(matias)).extracting(ReporteResponse::usuarioId).containsExactly(4L);
    }

    @Test
    void unModeradorVeCualquierReporte() {
        when(reporteRepository.findById(2L)).thenReturn(Optional.of(reporte(EstadoReporte.PENDIENTE)));

        assertThat(reporteService.obtener(2L, moderador).reportadoPor()).isEqualTo("matias.soto");
    }

    @Test
    void unReporteQueNoExisteDevuelve404() {
        when(reporteRepository.findById(50L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> reporteService.obtener(50L, moderador))
                .isInstanceOf(ApiException.class)
                .hasMessage("No existe el reporte con id 50")
                .extracting("status").isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void noSePuedeReportarConUnaNormaDesactivada() {
        Norma desactivada = norma();
        desactivada.setActiva(false);
        when(normaRepository.findById(1L)).thenReturn(Optional.of(desactivada));

        assertThatThrownBy(() -> reporteService.crear(
                new ReporteCrearRequest(TipoContenido.TEMA, 2L, 1L, "Publicidad de un servidor"), camila, "Bearer t"))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.CONFLICT);
        verify(foroClient, never()).obtener(any(), any(), any());
    }

    @Test
    void siElContenidoNoExisteEnElForoNoSeGuardaElReporte() {
        when(normaRepository.findById(1L)).thenReturn(Optional.of(norma()));
        when(foroClient.obtener(TipoContenido.TEMA, 99L, "Bearer t"))
                .thenThrow(ApiException.noEncontrado("No existe el tema con id 99 en el foro"));

        assertThatThrownBy(() -> reporteService.crear(
                new ReporteCrearRequest(TipoContenido.TEMA, 99L, 1L, "Tema con lenguaje ofensivo"), camila, "Bearer t"))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.NOT_FOUND);
        verify(reporteRepository, never()).save(any());
    }

    @Test
    void unUsuarioNoPuedeResolverReportes() {
        assertThatThrownBy(() -> reporteService.resolver(2L,
                new ReporteResolverRequest(EstadoReporte.RESUELTO, null), camila))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.FORBIDDEN);
        verify(reporteRepository, never()).findById(any());
    }

    @Test
    void unReporteNoSeCierraComoPendiente() {
        assertThatThrownBy(() -> reporteService.resolver(2L,
                new ReporteResolverRequest(EstadoReporte.PENDIENTE, null), moderador))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    void unaObservacionEnBlancoQuedaVacia() {
        when(reporteRepository.findById(2L)).thenReturn(Optional.of(reporte(EstadoReporte.PENDIENTE)));

        ReporteResponse r = reporteService.resolver(2L,
                new ReporteResolverRequest(EstadoReporte.RESUELTO, "   "), moderador);

        assertThat(r.estado()).isEqualTo(EstadoReporte.RESUELTO);
        assertThat(r.observacion()).isNull();
    }

    @Test
    void elAdminResuelveSinObservacion() {
        when(reporteRepository.findById(2L)).thenReturn(Optional.of(reporte(EstadoReporte.PENDIENTE)));

        ReporteResponse r = reporteService.resolver(2L,
                new ReporteResolverRequest(EstadoReporte.RESUELTO, null), new UsuarioActual(1L, "admin", "ADMIN"));

        assertThat(r.resueltoPor()).isEqualTo("admin");
        assertThat(r.observacion()).isNull();
    }

    @Test
    void elAdminEliminaUnReporteYaRevisado() {
        Reporte reporte = reporte(EstadoReporte.RESUELTO);
        when(reporteRepository.findById(2L)).thenReturn(Optional.of(reporte));

        reporteService.eliminar(2L, new UsuarioActual(1L, "admin", "ADMIN"));

        verify(sancionRepository).desvincularReporte(2L);
        verify(reporteRepository).delete(reporte);
    }

    @Test
    void elAutorNoRetiraUnReporteYaRevisado() {
        when(reporteRepository.findById(2L)).thenReturn(Optional.of(reporte(EstadoReporte.DESCARTADO)));

        assertThatThrownBy(() -> reporteService.eliminar(2L, matias))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.FORBIDDEN);
        verify(reporteRepository, never()).delete(any());
    }

    @Test
    void nadieMasRetiraUnReporteAjeno() {
        when(reporteRepository.findById(2L)).thenReturn(Optional.of(reporte(EstadoReporte.PENDIENTE)));

        assertThatThrownBy(() -> reporteService.eliminar(2L, moderador))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.FORBIDDEN);
        verify(sancionRepository, never()).desvincularReporte(any());
    }

    private static Norma norma() {
        Norma n = new Norma();
        n.setId(1L);
        n.setCodigo("N1");
        n.setTitulo("Respeto entre usuarios");
        n.setDescripcion("Sin insultos ni acoso");
        n.setGravedad(Gravedad.ALTA);
        n.setActiva(true);
        return n;
    }

    private static Reporte reporte(EstadoReporte estado) {
        Reporte r = new Reporte();
        r.setId(2L);
        r.setTipoContenido(TipoContenido.COMENTARIO);
        r.setContenidoId(3L);
        r.setNorma(norma());
        r.setMotivo("Comentario ofensivo");
        r.setUsuarioId(4L);
        r.setReportadoPor("matias.soto");
        r.setEstado(estado);
        return r;
    }
}
