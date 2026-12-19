package cl.agora.moderacion.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import cl.agora.moderacion.dto.NormaRequest;
import cl.agora.moderacion.dto.NormaResponse;
import cl.agora.moderacion.exception.ApiException;
import cl.agora.moderacion.model.Gravedad;
import cl.agora.moderacion.model.Norma;
import cl.agora.moderacion.repository.NormaRepository;
import cl.agora.moderacion.repository.ReporteRepository;
import cl.agora.moderacion.repository.SancionRepository;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

@ExtendWith(MockitoExtension.class)
class NormaServiceTest {

    @Mock
    private NormaRepository normaRepository;
    @Mock
    private ReporteRepository reporteRepository;
    @Mock
    private SancionRepository sancionRepository;

    private NormaService normaService;

    @BeforeEach
    void setUp() {
        normaService = new NormaService(normaRepository, reporteRepository, sancionRepository);
    }

    @Test
    void listarTodasOrdenaPorCodigo() {
        when(normaRepository.findAllByOrderByCodigoAsc()).thenReturn(List.of(norma(1L, "N1", true), norma(2L, "N2", false)));

        List<NormaResponse> normas = normaService.listar(false);

        assertThat(normas).extracting(NormaResponse::codigo).containsExactly("N1", "N2");
        verify(normaRepository, never()).findByActivaOrderByCodigoAsc(any());
    }

    @Test
    void listarSoloActivasFiltraEnElRepositorio() {
        when(normaRepository.findByActivaOrderByCodigoAsc(Boolean.TRUE)).thenReturn(List.of(norma(1L, "N1", true)));

        List<NormaResponse> normas = normaService.listar(true);

        assertThat(normas).singleElement().satisfies(n -> assertThat(n.activa()).isTrue());
        verify(normaRepository, never()).findAllByOrderByCodigoAsc();
    }

    @Test
    void obtenerDevuelveLaNorma() {
        when(normaRepository.findById(3L)).thenReturn(Optional.of(norma(3L, "N3", true)));

        NormaResponse n = normaService.obtener(3L);

        assertThat(n.id()).isEqualTo(3L);
        assertThat(n.gravedad()).isEqualTo(Gravedad.MEDIA);
    }

    @Test
    void obtenerUnaNormaQueNoExisteDevuelve404() {
        when(normaRepository.findById(99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> normaService.obtener(99L))
                .isInstanceOf(ApiException.class)
                .hasMessage("No existe la norma con id 99")
                .extracting("status").isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void crearNormalizaElCodigoYQuedaActivaSiNoSeIndica() {
        when(normaRepository.existsByCodigoIgnoreCase("N7")).thenReturn(false);
        when(normaRepository.save(any(Norma.class))).thenAnswer(inv -> {
            Norma n = inv.getArgument(0);
            n.setId(7L);
            return n;
        });

        NormaResponse n = normaService.crear(
                new NormaRequest(" n7 ", "  Sin spam  ", "  No publicar enlaces comerciales  ", Gravedad.BAJA, null));

        ArgumentCaptor<Norma> guardada = ArgumentCaptor.forClass(Norma.class);
        verify(normaRepository).save(guardada.capture());
        assertThat(guardada.getValue().getCodigo()).isEqualTo("N7");
        assertThat(guardada.getValue().getTitulo()).isEqualTo("Sin spam");
        assertThat(guardada.getValue().getDescripcion()).isEqualTo("No publicar enlaces comerciales");
        assertThat(n.id()).isEqualTo(7L);
        assertThat(n.activa()).isTrue();
    }

    @Test
    void crearConCodigoRepetidoDevuelve409() {
        when(normaRepository.existsByCodigoIgnoreCase("N1")).thenReturn(true);

        assertThatThrownBy(() -> normaService.crear(
                new NormaRequest("N1", "Respeto", "Sin insultos ni acoso", Gravedad.ALTA, true)))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.CONFLICT);
        verify(normaRepository, never()).save(any());
    }

    @Test
    void actualizarCambiaLosDatosYPuedeDesactivar() {
        Norma existente = norma(2L, "N2", true);
        when(normaRepository.findById(2L)).thenReturn(Optional.of(existente));
        when(normaRepository.existsByCodigoIgnoreCaseAndIdNot("N2", 2L)).thenReturn(false);

        NormaResponse n = normaService.actualizar(2L,
                new NormaRequest("n2", "Contenido fuera de tema", "Publicar en la categoría que corresponde",
                        Gravedad.BAJA, false));

        assertThat(n.titulo()).isEqualTo("Contenido fuera de tema");
        assertThat(n.gravedad()).isEqualTo(Gravedad.BAJA);
        assertThat(n.activa()).isFalse();
        assertThat(existente.getActiva()).isFalse();
    }

    @Test
    void actualizarConElCodigoDeOtraNormaDevuelve409() {
        when(normaRepository.findById(2L)).thenReturn(Optional.of(norma(2L, "N2", true)));
        when(normaRepository.existsByCodigoIgnoreCaseAndIdNot("N1", 2L)).thenReturn(true);

        assertThatThrownBy(() -> normaService.actualizar(2L,
                new NormaRequest("N1", "Otro título", "Otra descripción de la norma", Gravedad.MEDIA, null)))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("Ya existe otra norma")
                .extracting("status").isEqualTo(HttpStatus.CONFLICT);
    }

    @Test
    void eliminarUnaNormaSinUsoLaBorra() {
        Norma n = norma(5L, "N5", true);
        when(normaRepository.findById(5L)).thenReturn(Optional.of(n));
        when(reporteRepository.existsByNormaId(5L)).thenReturn(false);
        when(sancionRepository.existsByNormaId(5L)).thenReturn(false);

        normaService.eliminar(5L);

        verify(normaRepository).delete(n);
    }

    @Test
    void unaNormaCitadaEnReportesNoSeElimina() {
        when(normaRepository.findById(1L)).thenReturn(Optional.of(norma(1L, "N1", true)));
        when(reporteRepository.existsByNormaId(1L)).thenReturn(true);

        assertThatThrownBy(() -> normaService.eliminar(1L))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("Desactívela")
                .extracting("status").isEqualTo(HttpStatus.CONFLICT);
        verify(normaRepository, never()).delete(any());
    }

    @Test
    void unaNormaCitadaEnSancionesNoSeElimina() {
        when(normaRepository.findById(2L)).thenReturn(Optional.of(norma(2L, "N2", true)));
        when(reporteRepository.existsByNormaId(2L)).thenReturn(false);
        when(sancionRepository.existsByNormaId(2L)).thenReturn(true);

        assertThatThrownBy(() -> normaService.eliminar(2L))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.CONFLICT);
        verify(normaRepository, never()).delete(any());
    }

    @Test
    void buscarActivaRechazaUnaNormaDesactivada() {
        when(normaRepository.findById(9L)).thenReturn(Optional.of(norma(9L, "N9", false)));
        when(normaRepository.findById(1L)).thenReturn(Optional.of(norma(1L, "N1", true)));

        assertThatThrownBy(() -> normaService.buscarActiva(9L))
                .isInstanceOf(ApiException.class)
                .hasMessage("La norma N9 está desactivada");
        assertThat(normaService.buscarActiva(1L).getCodigo()).isEqualTo("N1");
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
}
