package cl.agora.foro.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import cl.agora.foro.dto.ComentarioRequest;
import cl.agora.foro.dto.ComentarioResponse;
import cl.agora.foro.exception.ApiException;
import cl.agora.foro.model.Categoria;
import cl.agora.foro.model.Comentario;
import cl.agora.foro.model.EstadoTema;
import cl.agora.foro.model.Tema;
import cl.agora.foro.repository.CategoriaRepository;
import cl.agora.foro.repository.ComentarioRepository;
import cl.agora.foro.repository.TemaRepository;
import cl.agora.foro.security.UsuarioActual;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

@ExtendWith(MockitoExtension.class)
class ComentarioServiceTest {

    @Mock
    private TemaRepository temaRepository;
    @Mock
    private ComentarioRepository comentarioRepository;
    @Mock
    private CategoriaRepository categoriaRepository;

    private ComentarioService comentarioService;

    private final UsuarioActual camila = new UsuarioActual(3L, "camila.diaz", "USUARIO");
    private final UsuarioActual matias = new UsuarioActual(4L, "matias.soto", "USUARIO");
    private final UsuarioActual moderador = new UsuarioActual(2L, "moderador", "MODERADOR");
    private final UsuarioActual admin = new UsuarioActual(1L, "admin", "ADMIN");

    @BeforeEach
    void setUp() {
        CategoriaService categoriaService = new CategoriaService(categoriaRepository, temaRepository);
        TemaService temaService = new TemaService(temaRepository, comentarioRepository, categoriaService);
        comentarioService = new ComentarioService(comentarioRepository, temaService);
    }

    @Test
    void comentarGuardaElAutorDelTokenYElTextoSinEspacios() {
        Tema tema = tema(1L, EstadoTema.ABIERTO);
        when(temaRepository.findById(1L)).thenReturn(Optional.of(tema));
        when(comentarioRepository.save(any(Comentario.class))).thenAnswer(inv -> {
            Comentario c = inv.getArgument(0);
            c.setId(20L);
            return c;
        });

        ComentarioResponse r = comentarioService.comentar(1L, new ComentarioRequest("  Buen aporte  "), matias);

        assertThat(r.id()).isEqualTo(20L);
        assertThat(r.temaId()).isEqualTo(1L);
        assertThat(r.usuarioId()).isEqualTo(4L);
        assertThat(r.autor()).isEqualTo("matias.soto");
        assertThat(r.contenido()).isEqualTo("Buen aporte");
        assertThat(r.baneado()).isFalse();
    }

    @Test
    void comentarEnTemaInexistenteDevuelve404() {
        when(temaRepository.findById(50L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> comentarioService.comentar(50L, new ComentarioRequest("Hola"), matias))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void listarPorTemaBaneadoDevuelve404AlUsuario() {
        when(temaRepository.findById(7L)).thenReturn(Optional.of(tema(7L, EstadoTema.BANEADO)));

        assertThatThrownBy(() -> comentarioService.listarPorTema(7L, null))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void obtenerComentarioVisible() {
        Comentario c = comentario(5L, tema(1L, EstadoTema.ABIERTO), false);
        when(comentarioRepository.findById(5L)).thenReturn(Optional.of(c));

        assertThat(comentarioService.obtener(5L, null).id()).isEqualTo(5L);
    }

    @Test
    void obtenerComentarioInexistenteDevuelve404() {
        when(comentarioRepository.findById(99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> comentarioService.obtener(99L, camila))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void comentarioBaneadoSoloLoObtieneQuienModera() {
        Comentario c = comentario(5L, tema(1L, EstadoTema.ABIERTO), true);
        when(comentarioRepository.findById(5L)).thenReturn(Optional.of(c));

        assertThatThrownBy(() -> comentarioService.obtener(5L, camila))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(comentarioService.obtener(5L, moderador).baneado()).isTrue();
    }

    @Test
    void comentarioDeUnTemaBaneadoNoLoVeElUsuario() {
        Comentario c = comentario(5L, tema(7L, EstadoTema.BANEADO), false);
        when(comentarioRepository.findById(5L)).thenReturn(Optional.of(c));

        assertThatThrownBy(() -> comentarioService.obtener(5L, camila))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(comentarioService.obtener(5L, admin).temaId()).isEqualTo(7L);
    }

    @Test
    void elAutorEditaSuComentario() {
        Comentario c = comentario(5L, tema(1L, EstadoTema.ABIERTO), false);
        when(comentarioRepository.findById(5L)).thenReturn(Optional.of(c));

        ComentarioResponse r = comentarioService.actualizar(5L, new ComentarioRequest("  Texto corregido "), matias);

        assertThat(r.contenido()).isEqualTo("Texto corregido");
        assertThat(r.fechaActualizacion()).isNotNull();
    }

    @Test
    void otroUsuarioNoPuedeEditarElComentario() {
        Comentario c = comentario(5L, tema(1L, EstadoTema.ABIERTO), false);
        when(comentarioRepository.findById(5L)).thenReturn(Optional.of(c));

        assertThatThrownBy(() -> comentarioService.actualizar(5L, new ComentarioRequest("Otro texto"), camila))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.FORBIDDEN);
        assertThatThrownBy(() -> comentarioService.actualizar(5L, new ComentarioRequest("Otro texto"), moderador))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(c.getContenido()).isEqualTo("Comentario 5");
    }

    @Test
    void elAutorNoPuedeEditarSuComentarioBaneado() {
        Comentario c = comentario(5L, tema(1L, EstadoTema.ABIERTO), true);
        when(comentarioRepository.findById(5L)).thenReturn(Optional.of(c));

        assertThatThrownBy(() -> comentarioService.actualizar(5L, new ComentarioRequest("Otro texto"), matias))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.CONFLICT);
    }

    @Test
    void elAutorEliminaSuComentario() {
        Comentario c = comentario(5L, tema(1L, EstadoTema.ABIERTO), false);
        when(comentarioRepository.findById(5L)).thenReturn(Optional.of(c));

        comentarioService.eliminar(5L, matias);

        verify(comentarioRepository).delete(c);
    }

    @Test
    void moderadorEliminaComentarioAjenoAunqueEsteBaneado() {
        Comentario c = comentario(5L, tema(1L, EstadoTema.ABIERTO), true);
        when(comentarioRepository.findById(5L)).thenReturn(Optional.of(c));

        comentarioService.eliminar(5L, moderador);

        verify(comentarioRepository).delete(c);
    }

    @Test
    void usuarioNoPuedeEliminarComentarioAjeno() {
        Comentario c = comentario(5L, tema(1L, EstadoTema.ABIERTO), false);
        when(comentarioRepository.findById(5L)).thenReturn(Optional.of(c));

        assertThatThrownBy(() -> comentarioService.eliminar(5L, camila))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.FORBIDDEN);
        verify(comentarioRepository, never()).delete(any());
    }

    @Test
    void elAutorNoVeSuComentarioBaneadoAlEliminarlo() {
        Comentario c = comentario(5L, tema(1L, EstadoTema.ABIERTO), true);
        when(comentarioRepository.findById(5L)).thenReturn(Optional.of(c));

        assertThatThrownBy(() -> comentarioService.eliminar(5L, matias))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.NOT_FOUND);
        verify(comentarioRepository, never()).delete(any());
    }

    @Test
    void adminRestauraUnComentarioBaneado() {
        Comentario c = comentario(5L, tema(1L, EstadoTema.ABIERTO), true);
        when(comentarioRepository.findById(5L)).thenReturn(Optional.of(c));

        ComentarioResponse r = comentarioService.cambiarBaneo(5L, false, admin);

        assertThat(r.baneado()).isFalse();
        assertThat(c.getFechaActualizacion()).isNotNull();
    }

    @Test
    void cambiarBaneoAlMismoEstadoDevuelve409() {
        when(comentarioRepository.findById(5L)).thenReturn(Optional.of(comentario(5L, tema(1L, EstadoTema.ABIERTO), true)));
        when(comentarioRepository.findById(6L)).thenReturn(Optional.of(comentario(6L, tema(1L, EstadoTema.ABIERTO), false)));

        assertThatThrownBy(() -> comentarioService.cambiarBaneo(5L, true, moderador))
                .isInstanceOf(ApiException.class)
                .hasMessage("El comentario ya está baneado")
                .extracting("status").isEqualTo(HttpStatus.CONFLICT);
        assertThatThrownBy(() -> comentarioService.cambiarBaneo(6L, false, moderador))
                .isInstanceOf(ApiException.class)
                .hasMessage("El comentario no está baneado")
                .extracting("status").isEqualTo(HttpStatus.CONFLICT);
    }

    @Test
    void sinSesionOConRolUsuarioNoSePuedeBanearUnComentario() {
        assertThatThrownBy(() -> comentarioService.cambiarBaneo(5L, true, null))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.FORBIDDEN);
        assertThatThrownBy(() -> comentarioService.cambiarBaneo(5L, true, camila))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.FORBIDDEN);
        verify(comentarioRepository, never()).findById(any());
    }

    @Test
    void cambiarBaneoDeComentarioInexistenteDevuelve404() {
        when(comentarioRepository.findById(99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> comentarioService.cambiarBaneo(99L, true, moderador))
                .isInstanceOf(ApiException.class)
                .extracting("status").isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void laListaGeneralFiltraPorAutorParaElModerador() {
        Tema abierto = tema(1L, EstadoTema.ABIERTO);
        Comentario deMatias = comentario(1L, abierto, true);
        Comentario deCamila = comentario(2L, abierto, false);
        deCamila.setUsuarioId(camila.id());
        when(comentarioRepository.findAllByOrderByFechaCreacionAsc()).thenReturn(List.of(deMatias, deCamila));

        assertThat(comentarioService.listar(matias.id(), null, moderador)).extracting(ComentarioResponse::id)
                .containsExactly(1L);
        assertThat(comentarioService.listar(null, false, moderador)).extracting(ComentarioResponse::id)
                .containsExactly(2L);
    }

    private static Tema tema(Long id, EstadoTema estado) {
        Categoria c = new Categoria();
        c.setId(1L);
        c.setNombre("Videojuegos");
        Tema t = new Tema();
        t.setId(id);
        t.setCategoria(c);
        t.setUsuarioId(3L);
        t.setAutor("camila.diaz");
        t.setTitulo("Tema " + id);
        t.setContenido("Contenido del tema " + id);
        t.setEstado(estado);
        t.setVistas(0L);
        return t;
    }

    private static Comentario comentario(Long id, Tema tema, boolean baneado) {
        Comentario c = new Comentario();
        c.setId(id);
        c.setTema(tema);
        c.setUsuarioId(4L);
        c.setAutor("matias.soto");
        c.setContenido("Comentario " + id);
        c.setBaneado(baneado);
        return c;
    }
}
