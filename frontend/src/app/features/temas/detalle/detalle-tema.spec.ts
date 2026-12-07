import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By, Title } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { AuthFacade } from '../../../core/facades/auth.facade';
import { ForoFacade } from '../../../core/facades/foro.facade';
import { ModeracionFacade } from '../../../core/facades/moderacion.facade';
import { Categoria, Comentario, Tema } from '../../../core/models/foro.model';
import { TipoContenido } from '../../../core/models/moderacion.model';
import { Resultado, exito, fallo, noEncontrado } from '../../../core/models/resultado.model';
import { Usuario } from '../../../core/models/usuario.model';
import { aUsuario } from '../../../core/repositories/usuario.repository';
import { ConfirmacionService } from '../../../core/services/confirmacion.service';
import { NotificacionService } from '../../../core/services/notificacion.service';
import { ComentarioItem } from '../../../shared/components/comentario-item';
import { DialogoMotivo } from '../../../shared/components/dialogo-motivo';
import { CATEGORIAS_DTO, NORMAS_DTO, USUARIOS_DTO, comentarioDto, temaDto } from '../../../../testing/datos-prueba';
import { esperar } from '../../../../testing/http-prueba';
import { DetalleTema } from './detalle-tema';

describe('DetalleTema', () => {
  let fixture: ComponentFixture<DetalleTema>;
  let el: HTMLElement;
  let router: Router;
  let titulo: Title;
  let notificaciones: NotificacionService;

  const cuenta = (nombre: string): Usuario => aUsuario(USUARIOS_DTO().find((u) => u.nombreUsuario === nombre)!);
  const CAMILA = cuenta('camila.diaz');
  const MATIAS = cuenta('matias.soto');
  const MODERADOR = cuenta('moderador');
  const ADMIN = cuenta('admin');

  const categorias: Categoria[] = CATEGORIAS_DTO().map((c) => ({ ...c, descripcion: c.descripcion ?? '', icono: 'cpu' }));
  const MOTIVO = 'Publicidad repetida en varios temas';

  // Tema 1 es de camila (usuarioId 3). Comentario 1 es de matias, el 2 de camila y el 3 está baneado.
  const COMENTARIOS = (): Comentario[] => [
    comentarioDto(1, 1),
    comentarioDto(2, 1, { usuarioId: 3, autor: 'camila.diaz', contenido: 'Gracias por responder' }),
    comentarioDto(3, 1, { baneado: true, contenido: 'Compra seguidores aquí' }),
  ];

  // ---- Fachadas falsas: leen signals, así la vista reacciona igual que con las reales ----
  const usuario = signal<Usuario | null>(null);
  const rol = computed(() => usuario()?.rol ?? null);
  const auth = {
    usuarioActual: usuario,
    rol,
    estaAutenticado: computed(() => usuario() !== null),
    esModerador: computed(() => rol() === 'MODERADOR' || rol() === 'ADMIN'),
  };

  const temas = signal<Tema[]>([]);
  const comentarios = signal<Comentario[]>([]);
  const esAutor = (x: { usuarioId: number }) => usuario()?.id === x.usuarioId;
  const foro = {
    temaPorId: (id: number) => temas().find((t) => t.id === id),
    puedeVerTema: (t: Tema) => t.estado !== 'BANEADO' || auth.esModerador(),
    categoriaPorId: (id: number) => categorias.find((c) => c.id === id),
    comentariosDeTema: (id: number) => comentarios().filter((c) => c.temaId === id),
    esAutor,
    puedeEditarTema: (t: Tema) => esAutor(t) && t.estado !== 'BANEADO',
    puedeCambiarEstado: (t: Tema) => t.estado !== 'BANEADO' && (esAutor(t) || auth.esModerador()),
    puedeEliminarTema: (t: Tema) => esAutor(t) || auth.esModerador(),
    puedeEditarComentario: (c: Comentario) => esAutor(c) && !c.baneado,
    puedeEliminarComentario: (c: Comentario) => esAutor(c) || auth.esModerador(),
    abrirTema: jasmine.createSpy('abrirTema'),
    comentar: jasmine.createSpy('comentar'),
    editarComentario: jasmine.createSpy('editarComentario'),
    eliminarComentario: jasmine.createSpy('eliminarComentario'),
    alternarEstadoTema: jasmine.createSpy('alternarEstadoTema'),
    eliminarTema: jasmine.createSpy('eliminarTema'),
  };

  const reportados = signal<string[]>([]);
  const moderacion = {
    normasActivas: signal(NORMAS_DTO().filter((n) => n.activa)),
    yaReportado: (tipo: TipoContenido, id: number) => reportados().includes(`${tipo}-${id}`),
    reportar: jasmine.createSpy('reportar'),
    banear: jasmine.createSpy('banear'),
    restaurar: jasmine.createSpy('restaurar'),
  };
  const confirmacion = { confirmar: jasmine.createSpy('confirmar') };

  // ---- Ayudas ----
  const texto = (selector: string): string | undefined => el.querySelector(selector)?.textContent?.trim();
  const botonTema = (etiqueta: string): HTMLButtonElement | undefined =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('.tema-acciones button')).find((b) => b.textContent?.trim() === etiqueta);
  const accionesTema = (): string[] =>
    Array.from(el.querySelectorAll('.tema-acciones a, .tema-acciones button')).map((b) => b.textContent!.trim());
  const items = (): ComentarioItem[] =>
    fixture.debugElement.queryAll(By.directive(ComentarioItem)).map((d) => d.componentInstance as ComentarioItem);
  const accionesComentario = (id: number): string[] =>
    Array.from(el.querySelectorAll(`#comentario-${id} .comentario-acciones button`)).map((b) => b.textContent!.trim());
  const dialogo = (): DialogoMotivo | undefined => fixture.debugElement.query(By.directive(DialogoMotivo))?.componentInstance;
  const areaComentario = (): HTMLTextAreaElement => el.querySelector('#nuevo-comentario')!;
  const botonComentar = (): HTMLButtonElement => el.querySelector('form button[type="submit"]')!;

  function pendiente<T>(): { promesa: Promise<T>; resolver: (valor: T) => void } {
    let resolver!: (valor: T) => void;
    const promesa = new Promise<T>((r) => (resolver = r));
    return { promesa, resolver };
  }

  async function estabilizar(): Promise<void> {
    fixture.detectChanges();
    await esperar();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function crear(id: number | string = 1): Promise<void> {
    fixture = TestBed.createComponent(DetalleTema);
    fixture.componentRef.setInput('id', id);
    el = fixture.nativeElement;
    await estabilizar();
  }

  function escribirComentario(contenido: string): void {
    areaComentario().value = contenido;
    areaComentario().dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  /** Llena el diálogo de norma + motivo y lo envía. */
  async function enviarDialogo(indiceNorma: number | null, motivo = MOTIVO): Promise<void> {
    if (indiceNorma !== null) {
      const select = el.querySelector<HTMLSelectElement>('#dm-norma')!;
      select.selectedIndex = indiceNorma;
      select.dispatchEvent(new Event('change'));
    }
    const area = el.querySelector<HTMLTextAreaElement>('#dm-motivo')!;
    area.value = motivo;
    area.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('app-dialogo-motivo button[type="submit"]')!.click();
    await estabilizar();
  }

  beforeEach(() => {
    usuario.set(null);
    reportados.set([]);
    temas.set([
      temaDto(1, { fechaActualizacion: '2026-11-02T10:00:00', vistas: 1 }),
      temaDto(2, { categoriaId: 2, usuarioId: 4, autor: 'matias.soto' }),
      temaDto(3, { estado: 'CERRADO' }),
      temaDto(7, { usuarioId: 4, autor: 'matias.soto', estado: 'BANEADO', titulo: 'Vendo cuentas' }),
      temaDto(8, { categoriaId: 99 }),
    ]);
    comentarios.set(COMENTARIOS());
    for (const espia of [
      foro.abrirTema,
      foro.comentar,
      foro.editarComentario,
      foro.eliminarComentario,
      foro.alternarEstadoTema,
      foro.eliminarTema,
      moderacion.reportar,
      moderacion.banear,
      moderacion.restaurar,
      confirmacion.confirmar,
    ]) {
      espia.calls.reset();
    }
    foro.abrirTema.and.callFake(async (id: number) => exito('', foro.temaPorId(id)));
    foro.comentar.and.resolveTo(exito('Comentario publicado.'));
    foro.editarComentario.and.resolveTo(exito('Comentario actualizado.'));
    foro.eliminarComentario.and.resolveTo(exito('Comentario eliminado.'));
    foro.alternarEstadoTema.and.resolveTo(exito('El tema quedó cerrado.'));
    foro.eliminarTema.and.resolveTo(exito('Tema eliminado.'));
    moderacion.reportar.and.resolveTo(exito('Reporte enviado.'));
    moderacion.banear.and.resolveTo(exito('Contenido baneado.'));
    moderacion.restaurar.and.resolveTo(exito('Contenido restaurado.'));
    confirmacion.confirmar.and.resolveTo(true);

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthFacade, useValue: auth },
        { provide: ForoFacade, useValue: foro },
        { provide: ModeracionFacade, useValue: moderacion },
        { provide: ConfirmacionService, useValue: confirmacion },
      ],
    });
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    titulo = TestBed.inject(Title);
    spyOn(titulo, 'setTitle');
    notificaciones = TestBed.inject(NotificacionService);
  });

  describe('carga del tema', () => {
    it('muestra el spinner mientras ms-foro responde y después el tema', async () => {
      const respuesta = pendiente<Resultado<Tema>>();
      foro.abrirTema.and.returnValue(respuesta.promesa);
      await crear('1');

      expect(foro.abrirTema).toHaveBeenCalledOnceWith(1);
      expect(texto('app-cargando')).toBe('Cargando el tema...');
      expect(el.querySelector('h1')).toBeNull();

      respuesta.resolver(exito('', temaDto(1)));
      await estabilizar();

      expect(texto('h1')).toBe('Tema de prueba 1');
      expect(titulo.setTitle).toHaveBeenCalledWith('Tema de prueba 1 | Ágora Foros');
    });

    it('si el tema ya no existe muestra el aviso de no encontrado', async () => {
      foro.abrirTema.and.resolveTo(noEncontrado('El tema no existe.'));
      await crear(1);

      expect(texto('app-estado-vacio h3')).toBe('El tema no existe');
      expect(el.querySelector('app-estado-vacio a')?.getAttribute('href')).toBe('/explorar');
    });

    it('si ms-foro responde bien pero el tema no está en la lista, también dice que no existe', async () => {
      await crear(99);

      expect(texto('app-estado-vacio h3')).toBe('El tema no existe');
      expect(titulo.setTitle).not.toHaveBeenCalled();
    });

    it('si ms-foro falla muestra el error y "Reintentar" lo vuelve a pedir', async () => {
      foro.abrirTema.and.resolveTo(fallo('No pudimos conectar con el servidor.'));
      await crear(1);

      expect(texto('app-estado-vacio h3')).toBe('No pudimos cargar el tema');
      expect(texto('app-estado-vacio p')).toBe('No pudimos conectar con el servidor.');

      foro.abrirTema.and.resolveTo(exito('', temaDto(1)));
      Array.from(el.querySelectorAll<HTMLButtonElement>('app-estado-vacio button')).find((b) => b.textContent?.includes('Reintentar'))!.click();
      await estabilizar();

      expect(foro.abrirTema).toHaveBeenCalledTimes(2);
      expect(foro.abrirTema.calls.mostRecent().args).toEqual([1]);
      expect(texto('h1')).toBe('Tema de prueba 1');
    });

    it('descarta la respuesta de una carga anterior que llega tarde', async () => {
      const primera = pendiente<Resultado<Tema>>();
      const segunda = pendiente<Resultado<Tema>>();
      foro.abrirTema.and.callFake((id: number) => (id === 1 ? primera.promesa : segunda.promesa));
      await crear(1);

      fixture.componentRef.setInput('id', 2);
      await estabilizar();
      expect(foro.abrirTema.calls.allArgs()).toEqual([[1], [2]]);

      segunda.resolver(exito('', temaDto(2)));
      await estabilizar();
      primera.resolver(fallo('Respuesta vieja'));
      await estabilizar();

      expect(texto('h1')).toBe('Tema de prueba 2');
      expect(el.textContent).not.toContain('Respuesta vieja');
    });

    it('vuelve a pedir el tema cuando cambia la sesión', async () => {
      await crear(1);
      expect(foro.abrirTema).toHaveBeenCalledTimes(1);

      usuario.set(MODERADOR);
      await estabilizar();

      expect(foro.abrirTema).toHaveBeenCalledTimes(2);
    });

    it('a quien no modera le muestra el tema baneado como retirado', async () => {
      usuario.set(MATIAS);
      await crear(7);

      expect(texto('app-estado-vacio h3')).toBe('Este tema fue retirado por moderación');
      expect(el.querySelector('app-estado-vacio img')?.getAttribute('src')).toBe('ilustraciones/moderado.svg');
      expect(el.textContent).not.toContain('Vendo cuentas');
      expect(titulo.setTitle).not.toHaveBeenCalled();
    });
  });

  describe('lo que se ve según el rol', () => {
    it('muestra el tema con su categoría, autor, vistas y comentarios visibles', async () => {
      await crear(1);

      const migas = Array.from(el.querySelectorAll('.breadcrumb a')).map((a) => a.getAttribute('href'));
      expect(migas).toEqual(['/', '/categorias/1']);
      expect(el.querySelector('a.chip-categoria')?.textContent).toContain('Tecnología y Programación');
      expect(texto('app-estado-badge')).toBe('Abierto');
      expect(texto('.tema-detalle header strong')).toBe('camila.diaz');
      expect(texto('.tema-detalle header .texto-suave')).toContain('editado');
      expect(texto('.tema-contenido')).toBe('Contenido del tema de prueba número 1, con más de veinte caracteres.');
      expect(texto('.tema-pie')).toContain('1 vista');
      expect(texto('.tema-pie')).toContain('2 comentarios');
      expect(texto('#titulo-comentarios')).toBe('Comentarios (2)');
      expect(items().length).toBe(3);
    });

    it('sin categoría conocida no muestra la miga ni el chip, y sin comentarios invita a responder', async () => {
      await crear(8);

      expect(el.querySelectorAll('.breadcrumb a').length).toBe(1);
      expect(el.querySelector('a.chip-categoria')).toBeNull();
      expect(texto('.tema-detalle header .texto-suave')).not.toContain('editado');
      expect(items().length).toBe(0);
      expect(el.querySelector('section[aria-labelledby] p.texto-suave')?.textContent).toContain('Todavía nadie comenta');
    });

    it('a una visita solo le ofrece iniciar sesión para responder', async () => {
      await crear(1);

      expect(accionesTema()).toEqual([]);
      expect(el.querySelector('#nuevo-comentario')).toBeNull();
      const enlace = el.querySelector<HTMLAnchorElement>('a[href^="/iniciar-sesion"]')!;
      expect(enlace.textContent?.trim()).toBe('Iniciar sesión');
      expect(enlace.getAttribute('href')).toBe('/iniciar-sesion?volver=%2Ftemas%2F1');
      expect(accionesComentario(1)).toEqual([]);
      expect(texto('.comentario-moderado')).toContain('Contenido moderado');
    });

    it('a la autora le ofrece editar, cerrar y eliminar su tema, pero no reportarlo', async () => {
      usuario.set(CAMILA);
      await crear(1);

      expect(accionesTema()).toEqual(['Editar', 'Cerrar tema', 'Eliminar']);
      expect(el.querySelector('.tema-acciones a')?.getAttribute('href')).toBe('/temas/1/editar');
      expect(accionesComentario(2)).toEqual(['Editar', 'Eliminar']);
      expect(accionesComentario(1)).toEqual(['Reportar']);
      expect(texto('#comentario-2 header')).toContain('Autor del tema');
      expect(areaComentario()).not.toBeNull();
    });

    it('a otra persona le ofrece reportar el tema, o le indica que ya lo reportó', async () => {
      usuario.set(MATIAS);
      await crear(1);
      expect(accionesTema()).toEqual(['Reportar']);
      expect(accionesComentario(1)).toEqual(['Editar', 'Eliminar']);

      reportados.set(['TEMA-1']);
      fixture.detectChanges();

      expect(botonTema('Reportado')?.disabled).toBeTrue();
      expect(botonTema('Reportar')).toBeUndefined();
    });

    it('al moderador le ofrece cerrar, banear y eliminar, y le muestra los comentarios baneados', async () => {
      usuario.set(MODERADOR);
      await crear(1);

      expect(accionesTema()).toEqual(['Cerrar tema', 'Reportar', 'Banear', 'Eliminar']);
      expect(accionesComentario(1)).toEqual(['Eliminar', 'Reportar', 'Banear']);
      expect(accionesComentario(3)).toEqual(['Eliminar', 'Restaurar']);
      expect(el.querySelector('.comentario-moderado')).toBeNull();
    });

    it('en un tema cerrado ofrece reabrirlo y no deja comentar', async () => {
      usuario.set(CAMILA);
      await crear(3);

      expect(botonTema('Reabrir tema')).toBeDefined();
      expect(el.querySelector('#nuevo-comentario')).toBeNull();
      expect(el.textContent).toContain('Este tema está cerrado y no recibe comentarios nuevos.');
    });

    it('al administrador le muestra el tema baneado con el aviso y el botón Restaurar', async () => {
      usuario.set(ADMIN);
      await crear(7);

      expect(texto('.alert-moderado')).toContain('Este tema está baneado');
      expect(accionesTema()).toEqual(['Restaurar', 'Eliminar']);
      expect(el.textContent).toContain('Este tema está baneado y no recibe comentarios nuevos.');
      expect(titulo.setTitle).toHaveBeenCalledWith('Vendo cuentas | Ágora Foros');
    });
  });

  describe('comentar', () => {
    beforeEach(async () => {
      usuario.set(MATIAS);
      await crear(1);
    });

    it('no publica un comentario vacío y muestra el error', async () => {
      botonComentar().click();
      await estabilizar();

      expect(foro.comentar).not.toHaveBeenCalled();
      expect(texto('form app-campo-error')).toBe('Este campo es obligatorio.');
      expect(areaComentario().classList).toContain('is-invalid');
      expect(botonComentar().disabled).toBeTrue();
    });

    it('publica el comentario, limpia el campo y avisa', async () => {
      const respuesta = pendiente<Resultado<Comentario>>();
      foro.comentar.and.returnValue(respuesta.promesa);
      escribirComentario('Muy buen aporte');

      botonComentar().click();
      fixture.detectChanges();
      expect(foro.comentar).toHaveBeenCalledOnceWith(1, 'Muy buen aporte');
      expect(botonComentar().disabled).toBeTrue();
      expect(botonComentar().textContent?.trim()).toBe('Publicando...');

      // Un segundo envío mientras espera no hace nada.
      await fixture.componentInstance['comentar']();
      expect(foro.comentar).toHaveBeenCalledTimes(1);

      respuesta.resolver(exito('Comentario publicado.'));
      await estabilizar();

      expect(areaComentario().value).toBe('');
      expect(texto('form app-campo-error')).toBe('');
      expect(botonComentar().textContent?.trim()).toBe('Comentar');
      expect(notificaciones.avisos()).toEqual([jasmine.objectContaining({ tipo: 'exito', mensaje: 'Comentario publicado.' })]);
    });

    it('si ms-foro rechaza el comentario conserva el texto y muestra el error', async () => {
      foro.comentar.and.resolveTo(fallo('El tema está cerrado.'));
      escribirComentario('Muy buen aporte');

      botonComentar().click();
      await estabilizar();

      expect(areaComentario().value).toBe('Muy buen aporte');
      expect(botonComentar().disabled).toBeFalse();
      expect(notificaciones.avisos()).toEqual([jasmine.objectContaining({ tipo: 'error', mensaje: 'El tema está cerrado.' })]);
    });

    it('guarda la edición de un comentario con su id', async () => {
      items()[0].editar.emit('Texto corregido');
      await estabilizar();

      expect(foro.editarComentario).toHaveBeenCalledOnceWith(1, 'Texto corregido');
      expect(notificaciones.avisos()[0].mensaje).toBe('Comentario actualizado.');
    });

    it('pide confirmación antes de eliminar un comentario', async () => {
      items()[0].eliminar.emit();
      await estabilizar();

      expect(confirmacion.confirmar).toHaveBeenCalledOnceWith({
        titulo: 'Eliminar comentario',
        mensaje: 'Vas a eliminar el comentario de matias.soto. Esta acción no se puede deshacer.',
        textoConfirmar: 'Eliminar',
        peligro: true,
      });
      expect(foro.eliminarComentario).toHaveBeenCalledOnceWith(1);
      expect(notificaciones.avisos()[0].mensaje).toBe('Comentario eliminado.');
    });

    it('no elimina el comentario si la persona cancela', async () => {
      confirmacion.confirmar.and.resolveTo(false);
      items()[0].eliminar.emit();
      await estabilizar();

      expect(foro.eliminarComentario).not.toHaveBeenCalled();
    });
  });

  describe('acciones sobre el tema', () => {
    beforeEach(() => usuario.set(CAMILA));

    it('cerrar el tema llama a la fachada y deshabilita los botones mientras responde', async () => {
      const respuesta = pendiente<Resultado<Tema>>();
      foro.alternarEstadoTema.and.returnValue(respuesta.promesa);
      await crear(1);

      botonTema('Cerrar tema')!.click();
      fixture.detectChanges();
      expect(foro.alternarEstadoTema).toHaveBeenCalledOnceWith(1);
      expect(botonTema('Cerrar tema')?.disabled).toBeTrue();
      expect(botonTema('Eliminar')?.disabled).toBeTrue();

      // Mientras responde, otro intento no hace nada.
      await fixture.componentInstance['alternarEstado']();
      await fixture.componentInstance['eliminarTema']();
      expect(foro.alternarEstadoTema).toHaveBeenCalledTimes(1);
      expect(confirmacion.confirmar).not.toHaveBeenCalled();

      respuesta.resolver(exito('El tema quedó cerrado.'));
      await estabilizar();
      expect(botonTema('Cerrar tema')?.disabled).toBeFalse();
      expect(notificaciones.avisos()[0].mensaje).toBe('El tema quedó cerrado.');
    });

    it('eliminar avisa cuántos comentarios se pierden y vuelve a explorar', async () => {
      await crear(1);

      botonTema('Eliminar')!.click();
      await estabilizar();

      expect(confirmacion.confirmar).toHaveBeenCalledOnceWith({
        titulo: 'Eliminar tema',
        mensaje: 'Vas a eliminar "Tema de prueba 1" junto con sus 3 comentarios. Esta acción no se puede deshacer.',
        textoConfirmar: 'Eliminar tema',
        peligro: true,
      });
      expect(foro.eliminarTema).toHaveBeenCalledOnceWith(1);
      expect(router.navigate).toHaveBeenCalledOnceWith(['/explorar']);
    });

    it('el aviso usa singular con un solo comentario y lo omite sin comentarios', async () => {
      comentarios.set([COMENTARIOS()[1]]);
      await crear(1);
      botonTema('Eliminar')!.click();
      await estabilizar();
      expect(confirmacion.confirmar.calls.mostRecent().args[0].mensaje).toBe(
        'Vas a eliminar "Tema de prueba 1" junto con su comentario. Esta acción no se puede deshacer.',
      );

      comentarios.set([]);
      fixture.detectChanges();
      botonTema('Eliminar')!.click();
      await estabilizar();
      expect(confirmacion.confirmar.calls.mostRecent().args[0].mensaje).toBe(
        'Vas a eliminar "Tema de prueba 1". Esta acción no se puede deshacer.',
      );
    });

    it('si no se pudo eliminar muestra el error y se queda en el tema', async () => {
      foro.eliminarTema.and.resolveTo(fallo('No se pudo eliminar el tema.'));
      await crear(1);

      botonTema('Eliminar')!.click();
      await estabilizar();

      expect(router.navigate).not.toHaveBeenCalled();
      expect(notificaciones.avisos()[0]).toEqual(jasmine.objectContaining({ tipo: 'error' }));
    });

    it('no elimina el tema si la persona cancela', async () => {
      confirmacion.confirmar.and.resolveTo(false);
      await crear(1);

      botonTema('Eliminar')!.click();
      await estabilizar();

      expect(foro.eliminarTema).not.toHaveBeenCalled();
      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('no intenta eliminar un tema que no está cargado', async () => {
      foro.abrirTema.and.resolveTo(noEncontrado('El tema no existe.'));
      await crear(99);

      await fixture.componentInstance['eliminarTema']();
      expect(confirmacion.confirmar).not.toHaveBeenCalled();
    });
  });

  describe('diálogo de moderación', () => {
    it('reportar un tema envía la norma y el motivo y cierra el diálogo', async () => {
      usuario.set(CAMILA);
      await crear(2);

      botonTema('Reportar')!.click();
      fixture.detectChanges();
      expect(texto('app-dialogo-motivo .modal-title')).toBe('Reportar tema');
      expect(texto('app-dialogo-motivo blockquote')).toBe('Tema de prueba 2');
      expect(texto('app-dialogo-motivo label[for="dm-motivo"]')).toBe('Cuéntanos qué pasa');
      expect(texto('app-dialogo-motivo button[type="submit"]')).toBe('Enviar reporte');

      await enviarDialogo(2);

      expect(moderacion.reportar).toHaveBeenCalledOnceWith({ tipoContenido: 'TEMA', contenidoId: 2, normaId: 2, motivo: MOTIVO });
      expect(dialogo()).toBeUndefined();
      expect(notificaciones.avisos()[0].mensaje).toBe('Reporte enviado.');
    });

    it('si el reporte llega sin norma envía la norma 0 para que el backend lo rechace', async () => {
      usuario.set(CAMILA);
      await crear(1);
      items()[0].reportar.emit();
      fixture.detectChanges();
      expect(texto('app-dialogo-motivo .modal-title')).toBe('Reportar comentario');
      expect(texto('app-dialogo-motivo blockquote')).toBe('Comentario 1 del tema 1');

      dialogo()!.confirmar.emit({ normaId: null, motivo: MOTIVO });
      await estabilizar();

      expect(moderacion.reportar).toHaveBeenCalledOnceWith({ tipoContenido: 'COMENTARIO', contenidoId: 1, normaId: 0, motivo: MOTIVO });
    });

    it('no abre el diálogo si ya reportó ese contenido y le avisa', async () => {
      usuario.set(CAMILA);
      reportados.set(['COMENTARIO-1']);
      await crear(1);

      items()[0].reportar.emit();
      fixture.detectChanges();

      expect(dialogo()).toBeUndefined();
      expect(notificaciones.avisos()).toEqual([
        jasmine.objectContaining({ tipo: 'info', mensaje: 'Ya reportaste este contenido. El equipo de moderación lo está revisando.' }),
      ]);
    });

    it('el moderador banea el tema con una norma y un motivo', async () => {
      usuario.set(MODERADOR);
      await crear(1);

      botonTema('Banear')!.click();
      fixture.detectChanges();
      expect(texto('app-dialogo-motivo .modal-title')).toBe('Banear tema');
      expect(el.querySelector('app-dialogo-motivo button[type="submit"]')?.classList).toContain('btn-danger');

      await enviarDialogo(1);

      expect(moderacion.banear).toHaveBeenCalledOnceWith('TEMA', 1, { normaId: 1, motivo: MOTIVO });
      expect(dialogo()).toBeUndefined();
    });

    it('el moderador restaura un tema baneado solo con el motivo', async () => {
      usuario.set(MODERADOR);
      await crear(7);

      botonTema('Restaurar')!.click();
      fixture.detectChanges();
      expect(texto('app-dialogo-motivo .modal-title')).toBe('Restaurar tema');
      expect(el.querySelector('#dm-norma')).toBeNull();

      await enviarDialogo(null);

      expect(moderacion.restaurar).toHaveBeenCalledOnceWith('TEMA', 7, MOTIVO);
    });

    it('el moderador banea y restaura comentarios', async () => {
      usuario.set(MODERADOR);
      await crear(1);

      items()[0].banear.emit();
      fixture.detectChanges();
      expect(texto('app-dialogo-motivo .modal-title')).toBe('Banear comentario');
      await enviarDialogo(1);
      expect(moderacion.banear).toHaveBeenCalledOnceWith('COMENTARIO', 1, { normaId: 1, motivo: MOTIVO });

      items()[2].restaurar.emit();
      fixture.detectChanges();
      expect(texto('app-dialogo-motivo .modal-title')).toBe('Restaurar comentario');
      await enviarDialogo(null);
      expect(moderacion.restaurar).toHaveBeenCalledOnceWith('COMENTARIO', 3, MOTIVO);
    });

    it('si la sanción falla deja el diálogo abierto y muestra el error', async () => {
      moderacion.banear.and.resolveTo(fallo('El contenido ya está baneado.'));
      usuario.set(MODERADOR);
      await crear(1);

      botonTema('Banear')!.click();
      fixture.detectChanges();
      await enviarDialogo(1);

      expect(dialogo()).toBeDefined();
      expect(notificaciones.avisos()[0]).toEqual(jasmine.objectContaining({ tipo: 'error', mensaje: 'El contenido ya está baneado.' }));
    });

    it('mientras espera la respuesta deja el botón del diálogo deshabilitado', async () => {
      const respuesta = pendiente<Resultado>();
      moderacion.banear.and.returnValue(respuesta.promesa);
      usuario.set(MODERADOR);
      await crear(1);

      botonTema('Banear')!.click();
      fixture.detectChanges();
      await enviarDialogo(1);

      const enviar = el.querySelector<HTMLButtonElement>('app-dialogo-motivo button[type="submit"]')!;
      expect(enviar.disabled).toBeTrue();
      expect(enviar.querySelector('.spinner-border')).not.toBeNull();

      respuesta.resolver(exito('Contenido baneado.'));
      await estabilizar();
      expect(dialogo()).toBeUndefined();
    });

    it('"Cancelar" cierra el diálogo sin llamar a la fachada', async () => {
      usuario.set(MODERADOR);
      await crear(1);

      botonTema('Banear')!.click();
      fixture.detectChanges();
      Array.from(el.querySelectorAll<HTMLButtonElement>('app-dialogo-motivo .modal-footer button')).find((b) => b.textContent?.trim() === 'Cancelar')!.click();
      fixture.detectChanges();

      expect(dialogo()).toBeUndefined();
      expect(moderacion.banear).not.toHaveBeenCalled();
    });

    it('si la persona cerró el diálogo mientras esperaba, no cierra el que abrió después', async () => {
      const respuesta = pendiente<Resultado>();
      moderacion.banear.and.returnValue(respuesta.promesa);
      usuario.set(MODERADOR);
      await crear(1);

      botonTema('Banear')!.click();
      fixture.detectChanges();
      await enviarDialogo(1);
      dialogo()!.cancelar.emit();
      fixture.detectChanges();
      items()[0].reportar.emit();
      fixture.detectChanges();

      respuesta.resolver(exito('Contenido baneado.'));
      await estabilizar();

      expect(texto('app-dialogo-motivo .modal-title')).toBe('Reportar comentario');
    });

    it('confirmar sin un diálogo abierto no hace nada', async () => {
      await crear(1);

      await fixture.componentInstance['confirmarDialogo']({ normaId: 1, motivo: MOTIVO });

      expect(moderacion.reportar).not.toHaveBeenCalled();
      expect(moderacion.banear).not.toHaveBeenCalled();
      expect(moderacion.restaurar).not.toHaveBeenCalled();
    });
  });
});
