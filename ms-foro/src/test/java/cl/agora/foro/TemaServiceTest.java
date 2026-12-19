package cl.agora.foro;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import cl.agora.foro.dto.ComentarioRequest;
import cl.agora.foro.dto.TemaActualizarRequest;
import cl.agora.foro.dto.TemaCrearRequest;
import cl.agora.foro.dto.TemaResponse;
import cl.agora.foro.exception.ApiException;
import cl.agora.foro.model.Categoria;
import cl.agora.foro.model.EstadoTema;
import cl.agora.foro.model.Tema;
import cl.agora.foro.repository.CategoriaRepository;
import cl.agora.foro.repository.ComentarioRepository;
import cl.agora.foro.repository.TemaRepository;
import cl.agora.foro.security.UsuarioActual;
import cl.agora.foro.service.CategoriaService;
import cl.agora.foro.service.ComentarioService;
import cl.agora.foro.service.TemaService;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;

@ExtendWith(MockitoExtension.class)
class TemaServiceTest {

    @Mock
    private TemaRepository temaRepository;
    @Mock
    private ComentarioRepository comentarioRepository;
    @Mock
    private CategoriaRepository categoriaRepository;

    private TemaService temaService;
    private ComentarioService comentarioService;

    private final UsuarioActual camila = new UsuarioActual(3L, "camila.diaz", "USUARIO");
    private final UsuarioActual matias = new UsuarioActual(4L, "matias.soto", "USUARIO");
    private final UsuarioActual moderador = new UsuarioActual(2L, "moderador", "MODERADOR");

    @BeforeEach
    void setUp() {
        CategoriaService categoriaService = new CategoriaService(categoriaRepository, temaRepository);
        temaService = new TemaService(temaRepository, comentarioRepository, categoriaService);
        comentarioService = new ComentarioService(comentarioRepository, temaService);
    }

    @Test
    void publicarTomaElAutorDelToken() {
        when(categoriaRepository.findById(2L)).thenReturn(Optional.of(categoria(2L)));
        when(temaRepository.save(any(Tema.class))).thenAnswer(inv -> {
            Tema t = inv.getArgument(0);
            t.setId(10L);
            return t;
        });

        TemaResponse r = temaService.publicar(new TemaCrearRequest(2L, "Torneo de diciembre", "Contenido del tema"), camila);

        assertThat(r.usuarioId()).isEqualTo(3L);
        assertThat(r.autor()).isEqualTo("camila.diaz");
        assertThat(r.estado()).isEqualTo(EstadoTema.ABIERTO);
    }

    @Test
    void publicarEnCategoriaInexistenteDevuelve404() {
        when(categoriaRepository.findById(99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> temaService.publicar(new TemaCrearRequest(99L, "Titulo valido", "Contenido valido"), camila))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void otroUsuarioNoPuedeEditarElContenido() {
        when(temaRepository.findById(1L)).thenReturn(Optional.of(tema(1L, camila)));

        assertThatThrownBy(() -> temaService.actualizar(1L, new TemaActualizarRequest(null, "Nuevo titulo", null, null), matias))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.FORBIDDEN);
    }

    @Test
    void moderadorPuedeCerrarUnTema() {
        when(temaRepository.findById(1L)).thenReturn(Optional.of(tema(1L, camila)));

        TemaResponse r = temaService.actualizar(1L, new TemaActualizarRequest(null, null, null, EstadoTema.CERRADO), moderador);

        assertThat(r.estado()).isEqualTo(EstadoTema.CERRADO);
    }

    @Test
    void moderadorPuedeEliminarTemaDeOtroYSeBorranSusComentarios() {
        Tema tema = tema(1L, camila);
        when(temaRepository.findById(1L)).thenReturn(Optional.of(tema));

        temaService.eliminar(1L, moderador);

        verify(comentarioRepository).eliminarPorTema(1L);
        verify(temaRepository).delete(tema);
    }

    @Test
    void usuarioNoPuedeEliminarTemaAjeno() {
        when(temaRepository.findById(1L)).thenReturn(Optional.of(tema(1L, camila)));

        assertThatThrownBy(() -> temaService.eliminar(1L, matias))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.FORBIDDEN);
        verify(temaRepository, never()).delete(any());
    }

    @Test
    void temaCerradoNoAceptaComentarios() {
        Tema tema = tema(1L, camila);
        tema.setEstado(EstadoTema.CERRADO);
        when(temaRepository.findById(1L)).thenReturn(Optional.of(tema));

        assertThatThrownBy(() -> comentarioService.comentar(1L, new ComentarioRequest("Hola"), matias))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.CONFLICT);
        verify(comentarioRepository, never()).save(any());
    }

    @Test
    void buscarConCategoriaInexistenteDevuelve404() {
        when(categoriaRepository.findById(99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> temaService.buscar(null, 99L, null, null, camila))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.NOT_FOUND);
        verify(temaRepository, never()).buscar(any(), any(), any(), any());
    }

    @Test
    void buscarLimpiaLosFiltrosDeTextoYPasaElEstadoComoTexto() {
        when(categoriaRepository.findById(1L)).thenReturn(Optional.of(categoria(1L)));
        when(temaRepository.buscar("torneo", 1L, null, "ABIERTO")).thenReturn(List.of(tema(1L, camila)));

        List<TemaResponse> r = temaService.buscar("  torneo ", 1L, "   ", EstadoTema.ABIERTO, camila);

        assertThat(r).extracting(TemaResponse::id).containsExactly(1L);
    }

    @Test
    void listarPorCategoriaOcultaLosBaneadosSoloAQuienNoModera() {
        Tema abierto = tema(1L, camila);
        Tema baneado = tema(7L, matias);
        baneado.setEstado(EstadoTema.BANEADO);
        when(categoriaRepository.findById(1L)).thenReturn(Optional.of(categoria(1L)));
        when(temaRepository.findByCategoriaIdOrderByFechaCreacionDesc(1L)).thenReturn(List.of(abierto, baneado));
        when(comentarioRepository.contarPorTemaYBaneo(1L, Boolean.FALSE)).thenReturn(2L);
        when(comentarioRepository.countByTemaId(1L)).thenReturn(3L);

        assertThat(temaService.listarPorCategoria(1L, camila)).extracting(TemaResponse::cantidadComentarios)
                .containsExactly(2L);
        assertThat(temaService.listarPorCategoria(1L, moderador)).extracting(TemaResponse::id)
                .containsExactly(1L, 7L);
    }

    @Test
    void masVistosAcotaElLimiteEntreUnoYVeinte() {
        when(temaRepository.masVistos(PageRequest.of(0, 1))).thenReturn(List.of(tema(1L, camila)));
        when(temaRepository.masVistos(PageRequest.of(0, 20))).thenReturn(List.of());
        when(temaRepository.masVistos(PageRequest.of(0, 5))).thenReturn(List.of(tema(2L, camila)));

        assertThat(temaService.masVistos(0)).extracting(TemaResponse::id).containsExactly(1L);
        assertThat(temaService.masVistos(100)).isEmpty();
        assertThat(temaService.masVistos(5)).extracting(TemaResponse::id).containsExactly(2L);
    }

    @Test
    void elAutorCambiaTituloContenidoCategoriaYEstado() {
        Tema tema = tema(1L, camila);
        when(temaRepository.findById(1L)).thenReturn(Optional.of(tema));
        when(categoriaRepository.findById(2L)).thenReturn(Optional.of(categoria(2L)));

        TemaResponse r = temaService.actualizar(1L, new TemaActualizarRequest(2L, " Nuevo titulo ",
                " Contenido nuevo del tema editado ", EstadoTema.CERRADO), camila);

        assertThat(r.categoriaId()).isEqualTo(2L);
        assertThat(r.titulo()).isEqualTo("Nuevo titulo");
        assertThat(r.contenido()).isEqualTo("Contenido nuevo del tema editado");
        assertThat(r.estado()).isEqualTo(EstadoTema.CERRADO);
        assertThat(r.fechaActualizacion()).isNotNull();
    }

    @Test
    void elAutorEditaSoloElContenidoYConservaElEstado() {
        Tema tema = tema(1L, camila);
        tema.setEstado(EstadoTema.CERRADO);
        when(temaRepository.findById(1L)).thenReturn(Optional.of(tema));

        TemaResponse r = temaService.actualizar(1L,
                new TemaActualizarRequest(null, null, "Contenido corregido por la autora", null), camila);

        assertThat(r.contenido()).isEqualTo("Contenido corregido por la autora");
        assertThat(r.titulo()).isEqualTo("Tema de prueba");
        assertThat(r.estado()).isEqualTo(EstadoTema.CERRADO);
    }

    @Test
    void otroUsuarioNoPuedeCambiarSoloElContenidoNiSoloLaCategoria() {
        when(temaRepository.findById(1L)).thenReturn(Optional.of(tema(1L, camila)));

        assertThatThrownBy(() -> temaService.actualizar(1L,
                new TemaActualizarRequest(null, null, "Contenido ajeno de otro usuario", null), moderador))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.FORBIDDEN);
        assertThatThrownBy(() -> temaService.actualizar(1L, new TemaActualizarRequest(2L, null, null, null), matias))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.FORBIDDEN);
        verify(categoriaRepository, never()).findById(any());
    }

    @Test
    void otroUsuarioNoPuedeCerrarElTema() {
        when(temaRepository.findById(1L)).thenReturn(Optional.of(tema(1L, camila)));

        assertThatThrownBy(() -> temaService.actualizar(1L, new TemaActualizarRequest(null, null, null, EstadoTema.CERRADO), matias))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.FORBIDDEN);
    }

    @Test
    void restaurarUnTemaQueNoEstaBaneadoDevuelve409() {
        when(temaRepository.findById(1L)).thenReturn(Optional.of(tema(1L, camila)));

        assertThatThrownBy(() -> temaService.cambiarBaneo(1L, false, moderador))
                .isInstanceOf(ApiException.class)
                .hasMessage("El tema no está baneado")
                .extracting("status").isEqualTo(HttpStatus.CONFLICT);
    }

    @Test
    void sinSesionNoSePuedeBanearUnTema() {
        assertThatThrownBy(() -> temaService.cambiarBaneo(1L, true, null))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.FORBIDDEN);
    }

    @Test
    void banearUnTemaInexistenteDevuelve404() {
        when(temaRepository.findById(99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> temaService.cambiarBaneo(99L, true, moderador))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void elAutorEliminaSuTema() {
        Tema tema = tema(1L, camila);
        when(temaRepository.findById(1L)).thenReturn(Optional.of(tema));
        when(comentarioRepository.eliminarPorTema(1L)).thenReturn(2);

        temaService.eliminar(1L, camila);

        verify(temaRepository).delete(tema);
    }

    private static Categoria categoria(Long id) {
        Categoria c = new Categoria();
        c.setId(id);
        c.setNombre("Categoria " + id);
        return c;
    }

    private static Tema tema(Long id, UsuarioActual autor) {
        Tema t = new Tema();
        t.setId(id);
        t.setCategoria(categoria(1L));
        t.setUsuarioId(autor.id());
        t.setAutor(autor.nombreUsuario());
        t.setTitulo("Tema de prueba");
        t.setContenido("Contenido de prueba");
        t.setEstado(EstadoTema.ABIERTO);
        t.setVistas(0L);
        return t;
    }
}
