package cl.agora.foro.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import cl.agora.foro.dto.CategoriaRequest;
import cl.agora.foro.dto.CategoriaResponse;
import cl.agora.foro.exception.ApiException;
import cl.agora.foro.model.Categoria;
import cl.agora.foro.repository.CategoriaRepository;
import cl.agora.foro.repository.TemaRepository;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;

@ExtendWith(MockitoExtension.class)
class CategoriaServiceTest {

    @Mock
    private CategoriaRepository categoriaRepository;
    @Mock
    private TemaRepository temaRepository;

    private CategoriaService categoriaService;

    @BeforeEach
    void setUp() {
        categoriaService = new CategoriaService(categoriaRepository, temaRepository);
    }

    @Test
    void listarDevuelveLasCategoriasConSuCantidadDeTemas() {
        when(categoriaRepository.findAll(Sort.by("id"))).thenReturn(List.of(categoria(1L, "Videojuegos"),
                categoria(2L, "Hardware")));
        when(temaRepository.countByCategoriaId(1L)).thenReturn(4L);
        when(temaRepository.countByCategoriaId(2L)).thenReturn(0L);

        List<CategoriaResponse> lista = categoriaService.listar();

        assertThat(lista).extracting(CategoriaResponse::nombre).containsExactly("Videojuegos", "Hardware");
        assertThat(lista).extracting(CategoriaResponse::cantidadTemas).containsExactly(4L, 0L);
    }

    @Test
    void obtenerCategoriaInexistenteDevuelve404() {
        when(categoriaRepository.findById(9L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> categoriaService.obtener(9L))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("9")
                .extracting("status").isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void obtenerCategoriaExistente() {
        Categoria c = categoria(1L, "Videojuegos");
        c.setDescripcion("Juegos de todo tipo");
        when(categoriaRepository.findById(1L)).thenReturn(Optional.of(c));
        when(temaRepository.countByCategoriaId(1L)).thenReturn(2L);

        CategoriaResponse r = categoriaService.obtener(1L);

        assertThat(r.id()).isEqualTo(1L);
        assertThat(r.descripcion()).isEqualTo("Juegos de todo tipo");
        assertThat(r.cantidadTemas()).isEqualTo(2L);
    }

    @Test
    void crearGuardaElNombreSinEspacios() {
        when(categoriaRepository.existsByNombreIgnoreCase("Retro")).thenReturn(false);
        when(categoriaRepository.save(any(Categoria.class))).thenAnswer(inv -> {
            Categoria c = inv.getArgument(0);
            c.setId(5L);
            return c;
        });

        CategoriaResponse r = categoriaService.crear(new CategoriaRequest("  Retro  ", "Consolas antiguas"));

        ArgumentCaptor<Categoria> guardada = ArgumentCaptor.forClass(Categoria.class);
        verify(categoriaRepository).save(guardada.capture());
        assertThat(guardada.getValue().getNombre()).isEqualTo("Retro");
        assertThat(r.id()).isEqualTo(5L);
        assertThat(r.descripcion()).isEqualTo("Consolas antiguas");
    }

    @Test
    void crearConNombreRepetidoDevuelve409() {
        when(categoriaRepository.existsByNombreIgnoreCase("Videojuegos")).thenReturn(true);

        assertThatThrownBy(() -> categoriaService.crear(new CategoriaRequest("Videojuegos", null)))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.CONFLICT);
        verify(categoriaRepository, never()).save(any());
    }

    @Test
    void actualizarCambiaNombreYDescripcion() {
        Categoria c = categoria(1L, "Videojuegos");
        when(categoriaRepository.findById(1L)).thenReturn(Optional.of(c));
        when(categoriaRepository.existsByNombreIgnoreCaseAndIdNot("Juegos", 1L)).thenReturn(false);

        CategoriaResponse r = categoriaService.actualizar(1L, new CategoriaRequest("Juegos", "Nueva descripcion"));

        assertThat(r.nombre()).isEqualTo("Juegos");
        assertThat(c.getDescripcion()).isEqualTo("Nueva descripcion");
    }

    @Test
    void actualizarConNombreDeOtraCategoriaDevuelve409() {
        Categoria c = categoria(1L, "Videojuegos");
        when(categoriaRepository.findById(1L)).thenReturn(Optional.of(c));
        when(categoriaRepository.existsByNombreIgnoreCaseAndIdNot("Hardware", 1L)).thenReturn(true);

        assertThatThrownBy(() -> categoriaService.actualizar(1L, new CategoriaRequest("Hardware", null)))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.CONFLICT);
        assertThat(c.getNombre()).isEqualTo("Videojuegos");
    }

    @Test
    void eliminarCategoriaSinTemas() {
        Categoria c = categoria(3L, "Vacia");
        when(categoriaRepository.findById(3L)).thenReturn(Optional.of(c));
        when(temaRepository.countByCategoriaId(3L)).thenReturn(0L);

        categoriaService.eliminar(3L);

        verify(categoriaRepository).delete(c);
    }

    @Test
    void eliminarCategoriaConUnTemaDevuelve409() {
        when(categoriaRepository.findById(1L)).thenReturn(Optional.of(categoria(1L, "Videojuegos")));
        when(temaRepository.countByCategoriaId(1L)).thenReturn(1L);

        assertThatThrownBy(() -> categoriaService.eliminar(1L))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("un tema publicado")
                .extracting("status").isEqualTo(HttpStatus.CONFLICT);
        verify(categoriaRepository, never()).delete(any());
    }

    @Test
    void eliminarCategoriaConVariosTemasIndicaLaCantidad() {
        when(categoriaRepository.findById(1L)).thenReturn(Optional.of(categoria(1L, "Videojuegos")));
        when(temaRepository.countByCategoriaId(1L)).thenReturn(3L);

        assertThatThrownBy(() -> categoriaService.eliminar(1L))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("3 temas publicados");
    }

    private static Categoria categoria(Long id, String nombre) {
        Categoria c = new Categoria();
        c.setId(id);
        c.setNombre(nombre);
        return c;
    }
}
