package cl.agora.moderacion.hateoas;

import static org.assertj.core.api.Assertions.assertThat;

import cl.agora.moderacion.dto.NormaResponse;
import cl.agora.moderacion.dto.ReporteResponse;
import cl.agora.moderacion.dto.SancionResponse;
import cl.agora.moderacion.model.EstadoReporte;
import cl.agora.moderacion.model.Gravedad;
import cl.agora.moderacion.model.TipoAccion;
import cl.agora.moderacion.model.TipoContenido;
import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.hateoas.CollectionModel;
import org.springframework.hateoas.EntityModel;
import org.springframework.hateoas.IanaLinkRelations;
import org.springframework.hateoas.Link;

class ModelAssemblerTest {

    private final EnlacesForo enlacesForo = new EnlacesForo("https://agora.example/");

    @Test
    void elEnlaceAlForoQuitaLaBarraFinal() {
        Link tema = enlacesForo.contenido(TipoContenido.TEMA, 7L);

        assertThat(tema.getHref()).isEqualTo("https://agora.example/api/temas/7");
        assertThat(tema.getRel().value()).isEqualTo("contenido");
    }

    @Test
    void elEnlaceAUnComentarioUsaSuRuta() {
        Link comentario = new EnlacesForo("http://localhost:8082").contenido(TipoContenido.COMENTARIO, 4L);

        assertThat(comentario.getHref()).isEqualTo("http://localhost:8082/api/comentarios/4");
    }

    @Test
    void unaNormaEnlazaASiMismaYALaLista() {
        EntityModel<NormaResponse> modelo = new NormaModelAssembler().toModel(
                new NormaResponse(1L, "N1", "Respeto", "Sin insultos", Gravedad.ALTA, true, LocalDateTime.now()));

        assertThat(modelo.getRequiredLink(IanaLinkRelations.SELF).getHref()).endsWith("/api/normas/1");
        assertThat(modelo.getRequiredLink("normas").getHref()).endsWith("/api/normas?soloActivas=false");
    }

    @Test
    void unReporteEnlazaASuNormaYAlContenidoDelForo() {
        CollectionModel<EntityModel<ReporteResponse>> lista =
                new ReporteModelAssembler(enlacesForo).toCollectionModel(List.of(reporte()));

        EntityModel<ReporteResponse> modelo = lista.getContent().iterator().next();
        assertThat(modelo.getRequiredLink(IanaLinkRelations.SELF).getHref()).endsWith("/api/reportes/2");
        assertThat(modelo.getRequiredLink("norma").getHref()).endsWith("/api/normas/1");
        assertThat(modelo.getRequiredLink("contenido").getHref()).isEqualTo("https://agora.example/api/comentarios/3");
    }

    @Test
    void unaSancionConNormaYReporteLosEnlaza() {
        EntityModel<SancionResponse> modelo = new SancionModelAssembler(enlacesForo).toModel(sancion(1L, 5L));

        assertThat(modelo.getRequiredLink(IanaLinkRelations.SELF).getHref()).endsWith("/api/sanciones/10");
        assertThat(modelo.getRequiredLink("norma").getHref()).endsWith("/api/normas/1");
        assertThat(modelo.getRequiredLink("reporte").getHref()).endsWith("/api/reportes/5");
        assertThat(modelo.getRequiredLink("contenido").getHref()).isEqualTo("https://agora.example/api/temas/7");
    }

    @Test
    void unaRestauracionSinNormaNiReporteNoTieneEsosEnlaces() {
        EntityModel<SancionResponse> modelo = new SancionModelAssembler(enlacesForo).toModel(sancion(null, null));

        assertThat(modelo.getLink("norma")).isEmpty();
        assertThat(modelo.getLink("reporte")).isEmpty();
        assertThat(modelo.getLinks()).hasSize(2);
    }

    private static ReporteResponse reporte() {
        return new ReporteResponse(2L, TipoContenido.COMENTARIO, 3L, 1L, "N1 Respeto", "Comentario ofensivo", 4L,
                "matias.soto", EstadoReporte.PENDIENTE, null, null, LocalDateTime.now(), null);
    }

    private static SancionResponse sancion(Long normaId, Long reporteId) {
        return new SancionResponse(10L, TipoContenido.TEMA, 7L, normaId == null ? TipoAccion.RESTAURAR : TipoAccion.BANEAR,
                normaId, normaId == null ? null : "N1 Respeto", "Venta de cuentas", 2L, "moderador", reporteId,
                LocalDateTime.now(), null);
    }
}
