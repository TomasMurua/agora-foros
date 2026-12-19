package cl.agora.foro.model;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDateTime;
import org.junit.jupiter.api.Test;

class ModeloTest {

    private static final LocalDateTime FECHA = LocalDateTime.of(2026, 10, 15, 12, 0);

    private final BooleanNumeroConverter converter = new BooleanNumeroConverter();

    @Test
    void elConvertidorGuardaLosBooleanosComoUnoOCero() {
        assertThat(converter.convertToDatabaseColumn(Boolean.TRUE)).isEqualTo(1);
        assertThat(converter.convertToDatabaseColumn(Boolean.FALSE)).isZero();
        assertThat(converter.convertToDatabaseColumn(null)).isZero();
    }

    @Test
    void elConvertidorLeeSoloElUnoComoVerdadero() {
        assertThat(converter.convertToEntityAttribute(1)).isTrue();
        assertThat(converter.convertToEntityAttribute(0)).isFalse();
        assertThat(converter.convertToEntityAttribute(null)).isFalse();
    }

    @Test
    void unTemaNuevoQuedaAbiertoSinVistasYConFecha() {
        Tema tema = new Tema();
        tema.setEstado(null);
        tema.setVistas(null);

        tema.antesDeGuardar();

        assertThat(tema.getEstado()).isEqualTo(EstadoTema.ABIERTO);
        assertThat(tema.getVistas()).isZero();
        assertThat(tema.getFechaCreacion()).isNotNull();
        assertThat(tema.estaBaneado()).isFalse();
    }

    @Test
    void unTemaConDatosLosConservaAlGuardar() {
        Tema tema = new Tema();
        tema.setEstado(EstadoTema.BANEADO);
        tema.setVistas(12L);
        tema.setFechaCreacion(FECHA);

        tema.antesDeGuardar();

        assertThat(tema.getEstado()).isEqualTo(EstadoTema.BANEADO);
        assertThat(tema.getVistas()).isEqualTo(12L);
        assertThat(tema.getFechaCreacion()).isEqualTo(FECHA);
        assertThat(tema.estaBaneado()).isTrue();
    }

    @Test
    void unComentarioSinMarcaDeBaneoQuedaVisible() {
        Comentario comentario = new Comentario();
        comentario.setBaneado(null);

        comentario.antesDeGuardar();

        assertThat(comentario.getBaneado()).isFalse();
        assertThat(comentario.getFechaCreacion()).isNotNull();
    }

    @Test
    void unComentarioBaneadoConservaSuEstadoYFecha() {
        Comentario comentario = new Comentario();
        comentario.setBaneado(Boolean.TRUE);
        comentario.setFechaCreacion(FECHA);

        comentario.antesDeGuardar();

        assertThat(comentario.estaBaneado()).isTrue();
        assertThat(comentario.getFechaCreacion()).isEqualTo(FECHA);
    }

    @Test
    void laCategoriaRecibeFechaSoloSiNoLaTiene() {
        Categoria nueva = new Categoria();
        nueva.antesDeGuardar();
        Categoria existente = new Categoria();
        existente.setFechaCreacion(FECHA);
        existente.antesDeGuardar();

        assertThat(nueva.getFechaCreacion()).isNotNull();
        assertThat(existente.getFechaCreacion()).isEqualTo(FECHA);
    }
}
