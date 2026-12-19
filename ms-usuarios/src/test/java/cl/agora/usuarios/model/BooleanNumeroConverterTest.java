package cl.agora.usuarios.model;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class BooleanNumeroConverterTest {

    private final BooleanNumeroConverter converter = new BooleanNumeroConverter();

    @Test
    void guardaVerdaderoComoUnoYLoDemasComoCero() {
        assertThat(converter.convertToDatabaseColumn(true)).isEqualTo(1);
        assertThat(converter.convertToDatabaseColumn(false)).isZero();
        assertThat(converter.convertToDatabaseColumn(null)).isZero();
    }

    @Test
    void soloElUnoSeLeeComoVerdadero() {
        assertThat(converter.convertToEntityAttribute(1)).isTrue();
        assertThat(converter.convertToEntityAttribute(0)).isFalse();
        assertThat(converter.convertToEntityAttribute(2)).isFalse();
        assertThat(converter.convertToEntityAttribute(null)).isFalse();
    }
}
