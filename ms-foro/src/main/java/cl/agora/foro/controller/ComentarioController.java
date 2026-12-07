package cl.agora.foro.controller;

import static org.springframework.hateoas.server.mvc.WebMvcLinkBuilder.linkTo;
import static org.springframework.hateoas.server.mvc.WebMvcLinkBuilder.methodOn;

import cl.agora.foro.dto.BaneoRequest;
import cl.agora.foro.dto.ComentarioRequest;
import cl.agora.foro.dto.ComentarioResponse;
import cl.agora.foro.dto.MensajeResponse;
import cl.agora.foro.hateoas.ComentarioModelAssembler;
import cl.agora.foro.security.UsuarioActual;
import cl.agora.foro.service.ComentarioService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.hateoas.CollectionModel;
import org.springframework.hateoas.EntityModel;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Comentarios individuales. Para listar o agregar comentarios de un tema ver TemaController. */
@RestController
@RequestMapping("/api/comentarios")
@RequiredArgsConstructor
public class ComentarioController {

    private final ComentarioService comentarioService;
    private final ComentarioModelAssembler assembler;

    /**
     * Comentarios de todo el foro, del más antiguo al más nuevo. Filtros opcionales:
     * ?usuarioId=3 (comentarios de una persona) y ?baneado=true (cola de moderación).
     * Quien no modera no ve comentarios baneados ni los de temas baneados.
     */
    @GetMapping
    public ResponseEntity<CollectionModel<EntityModel<ComentarioResponse>>> listar(
            @RequestParam(required = false) Long usuarioId,
            @RequestParam(required = false) Boolean baneado,
            @AuthenticationPrincipal Jwt jwt) {
        return ResponseEntity.ok(assembler.toCollectionModel(
                        comentarioService.listar(usuarioId, baneado, UsuarioActual.desde(jwt)))
                .add(linkTo(methodOn(ComentarioController.class).listar(usuarioId, baneado, null)).withSelfRel()));
    }

    @GetMapping("/{id}")
    public ResponseEntity<EntityModel<ComentarioResponse>> obtener(@PathVariable Long id, @AuthenticationPrincipal Jwt jwt) {
        return ResponseEntity.ok(assembler.toModel(comentarioService.obtener(id, UsuarioActual.desde(jwt))));
    }

    /** Banea (true) o restaura (false) un comentario. Lo usa ms-moderacion con el token del moderador. */
    @PutMapping("/{id}/baneo")
    public ResponseEntity<EntityModel<ComentarioResponse>> cambiarBaneo(@PathVariable Long id,
                                                                        @Valid @RequestBody BaneoRequest req,
                                                                        @AuthenticationPrincipal Jwt jwt) {
        return ResponseEntity.ok(assembler.toModel(
                comentarioService.cambiarBaneo(id, req.baneado(), UsuarioActual.desde(jwt))));
    }

    @PutMapping("/{id}")
    public ResponseEntity<EntityModel<ComentarioResponse>> actualizar(@PathVariable Long id,
                                                                      @Valid @RequestBody ComentarioRequest req,
                                                                      @AuthenticationPrincipal Jwt jwt) {
        return ResponseEntity.ok(assembler.toModel(comentarioService.actualizar(id, req, UsuarioActual.desde(jwt))));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<MensajeResponse> eliminar(@PathVariable Long id, @AuthenticationPrincipal Jwt jwt) {
        comentarioService.eliminar(id, UsuarioActual.desde(jwt));
        return ResponseEntity.ok(new MensajeResponse("Comentario " + id + " eliminado correctamente"));
    }
}
