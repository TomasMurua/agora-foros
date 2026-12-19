package cl.agora.moderacion.model;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDateTime;
import org.junit.jupiter.api.Test;

class EntidadesTest {

    private final BooleanNumeroConverter converter = new BooleanNumeroConverter();

    @Test
    void elConversorGuardaUnoOCero() {
        assertThat(converter.convertToDatabaseColumn(true)).isEqualTo(1);
        assertThat(converter.convertToDatabaseColumn(false)).isZero();
        assertThat(converter.convertToDatabaseColumn(null)).isZero();
    }

    @Test
    void elConversorLeeSoloElUnoComoVerdadero() {
        assertThat(converter.convertToEntityAttribute(1)).isTrue();
        assertThat(converter.convertToEntityAttribute(0)).isFalse();
        assertThat(converter.convertToEntityAttribute(null)).isFalse();
    }

    @Test
    void unaNormaNuevaQuedaActivaConFechaDeCreacion() {
        Norma norma = new Norma();
        norma.setActiva(null);
        assertThat(norma.estaActiva()).isFalse();

        norma.antesDeGuardar();

        assertThat(norma.estaActiva()).isTrue();
        assertThat(norma.getFechaCreacion()).isNotNull();
    }

    @Test
    void unaNormaConDatosNoLosPierdeAlGuardar() {
        LocalDateTime fecha = LocalDateTime.of(2026, 11, 2, 10, 0);
        Norma norma = new Norma();
        norma.setActiva(false);
        norma.setFechaCreacion(fecha);

        norma.antesDeGuardar();

        assertThat(norma.estaActiva()).isFalse();
        assertThat(norma.getFechaCreacion()).isEqualTo(fecha);
    }

    @Test
    void unReporteNuevoQuedaPendiente() {
        Reporte reporte = new Reporte();
        reporte.setEstado(null);

        reporte.antesDeGuardar();

        assertThat(reporte.estaPendiente()).isTrue();
        assertThat(reporte.getFechaCreacion()).isNotNull();
    }

    @Test
    void unReporteCerradoGuardaQuienLoRevisoYCuando() {
        LocalDateTime fecha = LocalDateTime.of(2026, 11, 2, 10, 0);
        Reporte reporte = new Reporte();
        reporte.setFechaCreacion(fecha);
        reporte.antesDeGuardar();

        reporte.cerrar(EstadoReporte.DESCARTADO, "moderador", "Cumple las normas");

        assertThat(reporte.getFechaCreacion()).isEqualTo(fecha);
        assertThat(reporte.estaPendiente()).isFalse();
        assertThat(reporte.getResueltoPor()).isEqualTo("moderador");
        assertThat(reporte.getObservacion()).isEqualTo("Cumple las normas");
        assertThat(reporte.getFechaResolucion()).isNotNull();
    }

    @Test
    void unaSancionRecibeLaFechaSoloSiNoLaTiene() {
        Sancion nueva = new Sancion();
        nueva.antesDeGuardar();
        assertThat(nueva.getFecha()).isNotNull();

        LocalDateTime fecha = LocalDateTime.of(2026, 11, 2, 10, 0);
        Sancion conFecha = new Sancion();
        conFecha.setFecha(fecha);
        conFecha.antesDeGuardar();
        assertThat(conFecha.getFecha()).isEqualTo(fecha);
    }
}
