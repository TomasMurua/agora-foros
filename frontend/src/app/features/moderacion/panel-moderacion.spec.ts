import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthFacade } from '../../core/facades/auth.facade';
import { ForoFacade } from '../../core/facades/foro.facade';
import { ModeracionFacade, ReporteDetallado } from '../../core/facades/moderacion.facade';
import { Comentario, Tema } from '../../core/models/foro.model';
import { Norma, Reporte } from '../../core/models/moderacion.model';
import { Resultado, exito, fallo } from '../../core/models/resultado.model';
import { Usuario } from '../../core/models/usuario.model';
import { aUsuario } from '../../core/repositories/usuario.repository';
import { ConfirmacionService } from '../../core/services/confirmacion.service';
import { NotificacionService } from '../../core/services/notificacion.service';
import {
  CATEGORIAS_DTO,
  NORMAS_DTO,
  TEMA_BANEADO_DTO,
  USUARIOS_DTO,
  comentarioDto,
  temaDto,
} from '../../../testing/datos-prueba';
import { esperar } from '../../../testing/http-prueba';
import { PanelModeracion } from './panel-moderacion';

/** Reporte ya convertido al modelo de la interfaz. */
function reporte(id: number, cambios: Partial<Reporte> = {}): Reporte {
  return {
    id,
    tipoContenido: 'TEMA',
    contenidoId: 2,
    normaId: 2,
    norma: 'N2 Sin spam',
    motivo: 'Publicidad repetida en varios temas',
    reportanteId: 3,
    reportante: 'camila.diaz',
    estado: 'PENDIENTE',
    fechaCreacion: `2026-11-1${id}T10:00:00`,
    fechaResolucion: null,
    resueltoPor: null,
    resolucion: null,
    ...cambios,
  };
}

describe('PanelModeracion', () => {
  let fixture: ComponentFixture<PanelModeracion>;
  let elemento: HTMLElement;
  let moderacion: {
    cantidadPendientes: WritableSignal<number>;
    reportesPendientes: WritableSignal<ReporteDetallado[]>;
    reportesCerrados: WritableSignal<ReporteDetallado[]>;
    temasBaneados: WritableSignal<Tema[]>;
    comentariosBaneados: WritableSignal<Comentario[]>;
    todosLosTemas: WritableSignal<Tema[]>;
    usuarios: WritableSignal<Usuario[]>;
    normasActivas: WritableSignal<Norma[]>;
    cargarPanel: jasmine.Spy;
    descartarReporte: jasmine.Spy;
    sancionarReporte: jasmine.Spy;
    banear: jasmine.Spy;
    restaurar: jasmine.Spy;
  };
  let foro: {
    temaPorId: jasmine.Spy;
    categoriaPorId: jasmine.Spy;
    alternarEstadoTema: jasmine.Spy;
    eliminarTema: jasmine.Spy;
    eliminarComentario: jasmine.Spy;
  };
  let auth: { esAdmin: WritableSignal<boolean> };
  let notificaciones: NotificacionService;
  let confirmar: jasmine.Spy;

  const MOTIVO = 'Publicidad repetida, infringe la norma de spam';
  const [N1, N2, N3] = NORMAS_DTO();

  /**
   * Reportes pendientes: uno de tema con norma activa, uno de comentario cuya
   * norma se desactivó y uno de un comentario que ya no existe (norma borrada).
   */
  const pendientes = (): ReporteDetallado[] => [
    {
      reporte: reporte(1),
      norma: N2,
      tema: temaDto(2, { autor: 'matias.soto' }),
      comentario: undefined,
      extracto: 'Tema de prueba 2',
      temaId: 2,
    },
    {
      reporte: reporte(2, { tipoContenido: 'COMENTARIO', contenidoId: 12, normaId: 3, norma: 'N3 Tema correcto', motivo: 'Está fuera de tema' }),
      norma: N3,
      tema: undefined,
      comentario: comentarioDto(12, 4),
      extracto: 'Comentario 12 del tema 4',
      temaId: 4,
    },
    {
      reporte: reporte(3, { tipoContenido: 'COMENTARIO', contenidoId: 40, normaId: 9, norma: 'N9 Antigua', reportante: 'matias.soto' }),
      norma: undefined,
      tema: undefined,
      comentario: undefined,
      extracto: 'Contenido eliminado',
      temaId: null,
    },
  ];

  const cerrados = (): ReporteDetallado[] => [
    {
      reporte: reporte(4, {
        estado: 'RESUELTO',
        resueltoPor: 'moderador',
        resolucion: 'Baneado por spam',
        fechaResolucion: '2026-11-20T10:00:00',
      }),
      norma: N2,
      tema: temaDto(2),
      comentario: undefined,
      extracto: 'Tema de prueba 2',
      temaId: 2,
    },
    {
      reporte: reporte(5, {
        tipoContenido: 'COMENTARIO',
        contenidoId: 13,
        normaId: 9,
        norma: 'N9 Antigua',
        estado: 'DESCARTADO',
        resueltoPor: 'admin',
        resolucion: 'Revisado: el contenido no infringe las normas.',
        fechaResolucion: '2026-11-19T10:00:00',
      }),
      norma: undefined,
      tema: undefined,
      comentario: comentarioDto(13, 4),
      extracto: 'Comentario 13 del tema 4',
      temaId: 4,
    },
  ];

  const COMENTARIO_BANEADO = () => comentarioDto(15, 4, { baneado: true, contenido: 'Compra seguidores baratos aquí' });

  beforeEach(() => {
    moderacion = {
      cantidadPendientes: signal(3),
      reportesPendientes: signal(pendientes()),
      reportesCerrados: signal(cerrados()),
      temasBaneados: signal([TEMA_BANEADO_DTO()]),
      comentariosBaneados: signal([COMENTARIO_BANEADO()]),
      todosLosTemas: signal([temaDto(1), temaDto(3, { estado: 'CERRADO' }), TEMA_BANEADO_DTO()]),
      usuarios: signal(USUARIOS_DTO().map(aUsuario)),
      normasActivas: signal([N1, N2]),
      cargarPanel: jasmine.createSpy('cargarPanel').and.resolveTo(exito('Panel actualizado.')),
      descartarReporte: jasmine.createSpy('descartarReporte').and.resolveTo(exito('El reporte quedó descartado.')),
      sancionarReporte: jasmine.createSpy('sancionarReporte').and.resolveTo(exito('El contenido quedó baneado y el reporte resuelto.')),
      banear: jasmine.createSpy('banear').and.resolveTo(exito('El tema quedó baneado.')),
      restaurar: jasmine.createSpy('restaurar').and.resolveTo(exito('El contenido volvió a estar visible.')),
    };
    foro = {
      temaPorId: jasmine.createSpy('temaPorId').and.callFake((id: number) => (id === 4 ? temaDto(4) : undefined)),
      categoriaPorId: jasmine
        .createSpy('categoriaPorId')
        .and.callFake((id: number) => CATEGORIAS_DTO().find((c) => c.id === id)),
      alternarEstadoTema: jasmine.createSpy('alternarEstadoTema').and.resolveTo(exito('El tema quedó cerrado.')),
      eliminarTema: jasmine.createSpy('eliminarTema').and.resolveTo(exito('El tema fue eliminado.')),
      eliminarComentario: jasmine.createSpy('eliminarComentario').and.resolveTo(exito('El comentario fue eliminado.')),
    };
    auth = { esAdmin: signal(false) };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ModeracionFacade, useValue: moderacion },
        { provide: ForoFacade, useValue: foro },
        { provide: AuthFacade, useValue: auth },
      ],
    });
    notificaciones = TestBed.inject(NotificacionService);
    confirmar = spyOn(TestBed.inject(ConfirmacionService), 'confirmar').and.resolveTo(true);
  });

  async function crear(): Promise<void> {
    fixture = TestBed.createComponent(PanelModeracion);
    elemento = fixture.nativeElement;
    fixture.detectChanges();
    await estabilizar();
  }

  // ---- Ayudantes ----

  async function estabilizar(): Promise<void> {
    await esperar();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function clic(b: HTMLElement): Promise<void> {
    b.click();
    await estabilizar();
  }

  const pestana = (nombre: string) =>
    Array.from(elemento.querySelectorAll<HTMLButtonElement>('button.pestana')).find((b) => b.textContent?.includes(nombre))!;
  const botonEn = (raiz: Element, texto: string) =>
    Array.from(raiz.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.includes(texto));
  const tarjetas = () => Array.from(elemento.querySelectorAll<HTMLElement>('.reporte-card'));
  const tarjeta = (extracto: string) => tarjetas().find((t) => t.querySelector('blockquote')?.textContent?.includes(extracto))!;
  const filasTemas = () => Array.from(elemento.querySelectorAll<HTMLElement>('#panel-contenido .lista-filas:first-of-type .fila'));
  const filaTema = (titulo: string) => filasTemas().find((f) => f.querySelector('a.fw-semibold')?.textContent?.trim() === titulo)!;
  const dialogo = () => elemento.querySelector<HTMLElement>('app-dialogo-motivo');
  const ultimoAviso = () => notificaciones.avisos().at(-1);

  function pendiente(espia: jasmine.Spy): (r: Resultado) => void {
    let resolver!: (r: Resultado) => void;
    espia.and.returnValue(new Promise<Resultado>((r) => (resolver = r)));
    return (r) => resolver(r);
  }

  /** Llena el diálogo de norma y motivo y lo envía. */
  async function completarDialogo(motivo: string, normaId?: number): Promise<void> {
    const d = dialogo()!;
    if (normaId !== undefined) {
      const select = d.querySelector<HTMLSelectElement>('#dm-norma')!;
      const indice = Array.from(select.options).findIndex((o) => o.textContent?.startsWith(`N${normaId} `));
      select.value = select.options[indice].value;
      select.dispatchEvent(new Event('change'));
    }
    const campo = d.querySelector<HTMLTextAreaElement>('#dm-motivo')!;
    campo.value = motivo;
    campo.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    d.querySelector('form')!.dispatchEvent(new Event('submit'));
    await estabilizar();
  }

  // ---- Pruebas ----

  describe('carga', () => {
    it('muestra un spinner mientras pide los datos del panel', async () => {
      const resolver = pendiente(moderacion.cargarPanel);
      await crear();

      expect(elemento.querySelector('[role="status"]')?.textContent).toContain('Cargando el panel...');
      expect(elemento.querySelector('#panel-reportes')).toBeNull();

      resolver(exito('Panel actualizado.'));
      await estabilizar();

      expect(elemento.querySelector('[role="status"]')).toBeNull();
      expect(elemento.querySelector('#panel-reportes')).not.toBeNull();
      expect(moderacion.cargarPanel).toHaveBeenCalledTimes(1);
    });

    it('muestra el error con un botón para reintentar y avisa del problema', async () => {
      moderacion.cargarPanel.and.resolveTo(fallo('No se pudo conectar con el servidor.'));
      await crear();

      expect(elemento.querySelector('app-estado-vacio h3')?.textContent).toBe('No se pudo cargar el panel');
      expect(elemento.querySelector('app-estado-vacio')?.textContent).toContain('No se pudo conectar con el servidor.');
      expect(ultimoAviso()).toEqual(jasmine.objectContaining({ tipo: 'error', mensaje: 'No se pudo conectar con el servidor.' }));
      expect(elemento.querySelector('#panel-reportes')).toBeNull();

      moderacion.cargarPanel.and.resolveTo(exito('Panel actualizado.'));
      await clic(botonEn(elemento.querySelector('app-estado-vacio')!, 'Reintentar')!);

      expect(moderacion.cargarPanel).toHaveBeenCalledTimes(2);
      expect(elemento.querySelector('#panel-reportes')).not.toBeNull();
    });
  });

  describe('pestañas', () => {
    beforeEach(crear);

    it('muestra el conteo de cada sección y resalta los reportes pendientes', () => {
      const conteo = (nombre: string) => pestana(nombre).querySelector('.badge')!;

      expect(conteo('Reportes').textContent).toBe('3');
      expect(conteo('Reportes').classList).toContain('badge-pendientes');
      expect(conteo('Contenido').textContent).toBe('2');
      expect(conteo('Contenido').classList).toContain('text-bg-light');
      expect(conteo('Usuarios').textContent).toBe('5');
      expect(pestana('Reportes').getAttribute('aria-selected')).toBe('true');
      expect(pestana('Reportes').classList).toContain('activa');
    });

    it('no resalta la pestaña de reportes si no hay pendientes', async () => {
      moderacion.cantidadPendientes.set(0);
      fixture.detectChanges();

      const conteo = pestana('Reportes').querySelector('.badge')!;
      expect(conteo.textContent).toBe('0');
      expect(conteo.classList).not.toContain('badge-pendientes');
      expect(conteo.classList).toContain('text-bg-light');
    });

    it('cambia de sección al hacer clic en otra pestaña', async () => {
      await clic(pestana('Contenido'));

      expect(pestana('Contenido').getAttribute('aria-selected')).toBe('true');
      expect(pestana('Reportes').getAttribute('aria-selected')).toBe('false');
      expect(elemento.querySelector('#panel-contenido')).not.toBeNull();
      expect(elemento.querySelector('#panel-reportes')).toBeNull();

      await clic(pestana('Usuarios'));
      expect(elemento.querySelector('#panel-usuarios')).not.toBeNull();
    });
  });

  describe('reportes pendientes', () => {
    beforeEach(crear);

    it('muestra un reporte de tema con su norma, el autor y el enlace al contenido', () => {
      const t = tarjeta('Tema de prueba 2');

      expect(t.textContent).toContain('Tema #2');
      expect(t.querySelector('.gravedad')!.textContent!.trim()).toBe('N2 · Sin spam');
      expect(t.querySelector('.gravedad')!.classList).toContain('gravedad-media');
      expect(t.querySelector('blockquote')!.textContent).toContain('por matias.soto');
      expect(t.textContent).toContain('Motivo: Publicidad repetida en varios temas');
      expect(t.textContent).toContain('Reportado por camila.diaz');
      expect(t.querySelector('a')!.getAttribute('href')).toBe('/temas/2');
    });

    it('muestra un reporte de comentario con el título del tema y enlaza al comentario', () => {
      const t = tarjeta('Comentario 12 del tema 4');

      expect(t.textContent).toContain('Comentario #12');
      expect(t.querySelector('.gravedad')!.textContent!.trim()).toBe('N3 · Tema correcto');
      expect(t.querySelector('blockquote')!.textContent).toContain('en «Tema de prueba 4» · por matias.soto');
      expect(t.querySelector('a')!.getAttribute('href')).toBe('/temas/4#comentario-12');
      expect(foro.temaPorId).toHaveBeenCalledWith(4);
    });

    it('usa el texto guardado de la norma y no enlaza si el contenido ya no existe', () => {
      const t = tarjeta('Contenido eliminado');

      expect(t.querySelector('.gravedad')).toBeNull();
      expect(t.textContent).toContain('N9 Antigua');
      expect(t.querySelector('blockquote span')).toBeNull();
      expect(t.querySelector('a')).toBeNull();
    });

    it('muestra el estado vacío cuando no hay reportes pendientes', async () => {
      moderacion.reportesPendientes.set([]);
      fixture.detectChanges();

      expect(tarjetas().length).toBe(0);
      expect(elemento.querySelector('#panel-reportes app-estado-vacio h3')?.textContent).toBe('No hay reportes pendientes');
    });

    it('lista los reportes atendidos con su resultado', () => {
      const filas = Array.from(elemento.querySelectorAll<HTMLElement>('#panel-reportes .lista-filas .fila'));
      expect(filas.length).toBe(2);

      const resuelto = filas[0];
      expect(resuelto.querySelector('.badge')!.textContent!.trim()).toBe('Resuelto');
      expect(resuelto.querySelector('.badge')!.classList).toContain('text-bg-success');
      expect(resuelto.textContent).toContain('Tema · N2 · reportado por camila.diaz');
      expect(resuelto.textContent).toContain('Baneado por spam (moderador,');

      const descartado = filas[1];
      expect(descartado.querySelector('.badge')!.textContent!.trim()).toBe('Descartado');
      expect(descartado.querySelector('.badge')!.classList).toContain('text-bg-secondary');
      expect(descartado.textContent).toContain('Comentario · N9 Antigua');
    });

    it('avisa cuando todavía no hay reportes atendidos', async () => {
      moderacion.reportesCerrados.set([]);
      fixture.detectChanges();

      expect(elemento.querySelector('#panel-reportes')!.textContent).toContain('Todavía no hay reportes atendidos.');
    });

    describe('banear y resolver', () => {
      it('abre el diálogo con la norma del reporte ya elegida si sigue activa', async () => {
        await clic(botonEn(tarjeta('Tema de prueba 2'), 'Banear y resolver')!);

        expect(dialogo()).not.toBeNull();
        expect(dialogo()!.querySelector('.modal-title')!.textContent).toContain('Banear y resolver reporte');
        expect(dialogo()!.querySelector('blockquote')!.textContent).toContain('Tema de prueba 2');
        const select = dialogo()!.querySelector<HTMLSelectElement>('#dm-norma')!;
        expect(select.selectedOptions[0].textContent).toContain('N2 · Sin spam');
        // Solo se pueden citar las normas activas.
        expect(select.options.length).toBe(3);
      });

      it('sanciona el reporte con la norma y el motivo, y cierra el diálogo', async () => {
        await clic(botonEn(tarjeta('Tema de prueba 2'), 'Banear y resolver')!);
        await completarDialogo(`  ${MOTIVO}  `);

        expect(moderacion.sancionarReporte).toHaveBeenCalledOnceWith(1, { normaId: 2, motivo: MOTIVO });
        expect(ultimoAviso()).toEqual(
          jasmine.objectContaining({ tipo: 'exito', mensaje: 'El contenido quedó baneado y el reporte resuelto.' }),
        );
        expect(dialogo()).toBeNull();
      });

      it('obliga a elegir otra norma si la del reporte se desactivó', async () => {
        await clic(botonEn(tarjeta('Comentario 12 del tema 4'), 'Banear y resolver')!);

        const select = dialogo()!.querySelector<HTMLSelectElement>('#dm-norma')!;
        expect(select.selectedOptions[0].textContent).toContain('Elige una norma');

        await completarDialogo(MOTIVO);
        expect(moderacion.sancionarReporte).not.toHaveBeenCalled();
        expect(dialogo()!.textContent).toContain('Elige la norma que se infringe.');

        await completarDialogo(MOTIVO, 1);
        expect(moderacion.sancionarReporte).toHaveBeenCalledOnceWith(2, { normaId: 1, motivo: MOTIVO });
      });

      it('no elige norma si la del reporte ya no existe', async () => {
        await clic(botonEn(tarjeta('Contenido eliminado'), 'Banear y resolver')!);

        expect(dialogo()!.querySelector<HTMLSelectElement>('#dm-norma')!.selectedOptions[0].textContent).toContain(
          'Elige una norma',
        );
      });

      it('deja el diálogo abierto y muestra el error si la sanción falla', async () => {
        moderacion.sancionarReporte.and.resolveTo(fallo('El contenido ya está baneado.'));
        await clic(botonEn(tarjeta('Tema de prueba 2'), 'Banear y resolver')!);
        await completarDialogo(MOTIVO);

        expect(ultimoAviso()).toEqual(jasmine.objectContaining({ tipo: 'error', mensaje: 'El contenido ya está baneado.' }));
        expect(dialogo()).not.toBeNull();
      });

      it('bloquea el diálogo y los botones mientras se procesa la sanción', async () => {
        const resolver = pendiente(moderacion.sancionarReporte);
        await clic(botonEn(tarjeta('Tema de prueba 2'), 'Banear y resolver')!);
        await completarDialogo(MOTIVO);

        const enviar = dialogo()!.querySelector<HTMLButtonElement>('button[type="submit"]')!;
        expect(enviar.disabled).toBeTrue();
        expect(enviar.querySelector('.spinner-border')).not.toBeNull();
        expect(botonEn(tarjeta('Contenido eliminado'), 'Descartar')!.disabled).toBeTrue();
        expect(botonEn(tarjeta('Contenido eliminado'), 'Banear y resolver')!.disabled).toBeTrue();

        resolver(exito('El contenido quedó baneado y el reporte resuelto.'));
        await estabilizar();

        expect(dialogo()).toBeNull();
        expect(botonEn(tarjeta('Contenido eliminado'), 'Descartar')!.disabled).toBeFalse();
      });

      it('cancelar cierra el diálogo sin sancionar', async () => {
        await clic(botonEn(tarjeta('Tema de prueba 2'), 'Banear y resolver')!);
        await clic(botonEn(dialogo()!, 'Cancelar')!);

        expect(dialogo()).toBeNull();
        expect(moderacion.sancionarReporte).not.toHaveBeenCalled();
      });
    });

    describe('descartar', () => {
      it('pide confirmación y descarta el reporte con la resolución estándar', async () => {
        await clic(botonEn(tarjeta('Tema de prueba 2'), 'Descartar')!);

        expect(confirmar).toHaveBeenCalledOnceWith({
          titulo: 'Descartar reporte',
          mensaje: 'El contenido "Tema de prueba 2" seguirá publicado y el reporte quedará cerrado como descartado.',
          textoConfirmar: 'Descartar reporte',
        });
        expect(moderacion.descartarReporte).toHaveBeenCalledOnceWith(1, 'Revisado: el contenido no infringe las normas.');
        expect(ultimoAviso()).toEqual(jasmine.objectContaining({ tipo: 'exito', mensaje: 'El reporte quedó descartado.' }));
      });

      it('no descarta si se cancela la confirmación', async () => {
        confirmar.and.resolveTo(false);

        await clic(botonEn(tarjeta('Tema de prueba 2'), 'Descartar')!);

        expect(moderacion.descartarReporte).not.toHaveBeenCalled();
        expect(notificaciones.avisos()).toEqual([]);
      });
    });
  });

  describe('contenido', () => {
    beforeEach(async () => {
      await crear();
      await clic(pestana('Contenido'));
    });

    it('lista los temas con autor, categoría, estado y las acciones que corresponden', () => {
      expect(filasTemas().length).toBe(3);

      const abierto = filaTema('Tema de prueba 1');
      expect(abierto.textContent).toContain('camila.diaz · Tecnología y Programación');
      expect(abierto.querySelector('app-estado-badge')!.textContent).toContain('Abierto');
      expect(abierto.querySelector('a')!.getAttribute('href')).toBe('/temas/1');
      expect(botonEn(abierto, 'Cerrar')!.querySelector('.bi-lock')).not.toBeNull();
      expect(botonEn(abierto, 'Banear')).toBeDefined();
      expect(botonEn(abierto, 'Restaurar')).toBeUndefined();
      expect(abierto.querySelector('[aria-label="Eliminar Tema de prueba 1"]')).not.toBeNull();

      const cerrado = filaTema('Tema de prueba 3');
      expect(botonEn(cerrado, 'Reabrir')!.querySelector('.bi-unlock')).not.toBeNull();

      const baneado = filaTema('Vendo cuentas');
      expect(baneado.classList).toContain('fila-baneada');
      expect(botonEn(baneado, 'Restaurar')).toBeDefined();
      expect(botonEn(baneado, 'Cerrar')).toBeUndefined();
      expect(botonEn(baneado, 'Banear')).toBeUndefined();
    });

    it('cierra o reabre un tema y muestra el resultado', async () => {
      await clic(botonEn(filaTema('Tema de prueba 1'), 'Cerrar')!);

      expect(foro.alternarEstadoTema).toHaveBeenCalledOnceWith(1);
      expect(ultimoAviso()).toEqual(jasmine.objectContaining({ tipo: 'exito', mensaje: 'El tema quedó cerrado.' }));
    });

    it('deshabilita las acciones mientras procesa e ignora un segundo intento', async () => {
      const resolver = pendiente(foro.alternarEstadoTema);
      await clic(botonEn(filaTema('Tema de prueba 1'), 'Cerrar')!);

      expect(filasTemas().every((f) => Array.from(f.querySelectorAll('button')).every((b) => b.disabled))).toBeTrue();

      await fixture.componentInstance['alternarEstado'](temaDto(3));
      expect(foro.alternarEstadoTema).toHaveBeenCalledOnceWith(1);

      resolver(exito('El tema quedó cerrado.'));
      await estabilizar();

      expect(botonEn(filaTema('Tema de prueba 3'), 'Reabrir')!.disabled).toBeFalse();
    });

    it('banea un tema citando una norma y un motivo', async () => {
      await clic(botonEn(filaTema('Tema de prueba 1'), 'Banear')!);

      expect(dialogo()!.querySelector('.modal-title')!.textContent).toContain('Banear tema');
      expect(dialogo()!.querySelector('blockquote')!.textContent).toContain('Tema de prueba 1');

      await completarDialogo(MOTIVO, 2);

      expect(moderacion.banear).toHaveBeenCalledOnceWith('TEMA', 1, { normaId: 2, motivo: MOTIVO });
      expect(ultimoAviso()?.mensaje).toBe('El tema quedó baneado.');
      expect(dialogo()).toBeNull();
    });

    it('restaura un tema baneado pidiendo solo el motivo', async () => {
      await clic(botonEn(filaTema('Vendo cuentas'), 'Restaurar')!);

      expect(dialogo()!.querySelector('.modal-title')!.textContent).toContain('Restaurar contenido');
      expect(dialogo()!.querySelector('#dm-norma')).toBeNull();
      expect(dialogo()!.querySelector<HTMLButtonElement>('button[type="submit"]')!.classList).toContain('btn-primary');

      await completarDialogo('Se revisó y no infringía las normas');

      expect(moderacion.restaurar).toHaveBeenCalledOnceWith('TEMA', 7, 'Se revisó y no infringía las normas');
      expect(dialogo()).toBeNull();
    });

    it('pide confirmación antes de eliminar un tema', async () => {
      await clic(filaTema('Tema de prueba 1').querySelector<HTMLButtonElement>('[aria-label="Eliminar Tema de prueba 1"]')!);

      expect(confirmar).toHaveBeenCalledOnceWith({
        titulo: 'Eliminar tema',
        mensaje: 'Vas a eliminar "Tema de prueba 1" y todos sus comentarios. Esta acción no se puede deshacer.',
        textoConfirmar: 'Eliminar tema',
        peligro: true,
      });
      expect(foro.eliminarTema).toHaveBeenCalledOnceWith(1);
      expect(ultimoAviso()?.mensaje).toBe('El tema fue eliminado.');
    });

    it('no elimina el tema si se cancela', async () => {
      confirmar.and.resolveTo(false);

      await clic(filaTema('Tema de prueba 1').querySelector<HTMLButtonElement>('[aria-label="Eliminar Tema de prueba 1"]')!);

      expect(foro.eliminarTema).not.toHaveBeenCalled();
    });

    describe('comentarios baneados', () => {
      const filaComentario = () => elemento.querySelector<HTMLElement>('#panel-contenido .lista-filas:last-of-type .fila')!;

      it('muestra el comentario, su autor y el tema donde está', () => {
        const fila = filaComentario();

        expect(fila.textContent).toContain('Compra seguidores baratos aquí');
        expect(fila.textContent).toContain('matias.soto en');
        expect(fila.querySelector('a')!.textContent).toBe('Tema de prueba 4');
        expect(fila.querySelector('a')!.getAttribute('href')).toBe('/temas/4');
      });

      it('dice "Tema eliminado" si el tema del comentario ya no existe', async () => {
        moderacion.comentariosBaneados.set([comentarioDto(16, 9, { baneado: true })]);
        fixture.detectChanges();

        expect(filaComentario().querySelector('a')!.textContent).toBe('Tema eliminado');
      });

      it('restaura un comentario baneado', async () => {
        await clic(botonEn(filaComentario(), 'Restaurar')!);

        expect(dialogo()!.querySelector('blockquote')!.textContent).toContain('Compra seguidores baratos aquí');
        await completarDialogo('El comentario se ajusta a las normas');

        expect(moderacion.restaurar).toHaveBeenCalledOnceWith('COMENTARIO', 15, 'El comentario se ajusta a las normas');
      });

      it('pide confirmación y elimina el comentario', async () => {
        await clic(filaComentario().querySelector<HTMLButtonElement>('[aria-label="Eliminar comentario"]')!);

        expect(confirmar).toHaveBeenCalledOnceWith({
          titulo: 'Eliminar comentario',
          mensaje: 'El comentario se borrará de forma definitiva.',
          textoConfirmar: 'Eliminar',
          peligro: true,
        });
        expect(foro.eliminarComentario).toHaveBeenCalledOnceWith(15);
      });

      it('no elimina el comentario si se cancela', async () => {
        confirmar.and.resolveTo(false);

        await clic(filaComentario().querySelector<HTMLButtonElement>('[aria-label="Eliminar comentario"]')!);

        expect(foro.eliminarComentario).not.toHaveBeenCalled();
      });

      it('avisa cuando no hay comentarios baneados', async () => {
        moderacion.comentariosBaneados.set([]);
        fixture.detectChanges();

        expect(elemento.querySelector('#panel-contenido')!.textContent).toContain('No hay comentarios baneados.');
      });
    });
  });

  describe('usuarios', () => {
    it('muestra las cuentas en solo lectura, con su rol y si están bloqueadas', async () => {
      await crear();
      await clic(pestana('Usuarios'));

      const tarjetasUsuario = Array.from(elemento.querySelectorAll<HTMLElement>('.usuario-card'));
      expect(tarjetasUsuario.length).toBe(5);
      expect(tarjetasUsuario[0].querySelector('.rol-badge')!.textContent).toBe('Administrador');
      expect(tarjetasUsuario[0].querySelector('.rol-badge')!.classList).toContain('rol-admin');
      expect(tarjetasUsuario[2].textContent).toContain('@camila.diaz · camila.diaz@agoraforos.cl');

      const fernanda = tarjetasUsuario[4];
      expect(fernanda.classList).toContain('usuario-bloqueado');
      expect(fernanda.querySelector('.text-bg-danger')!.textContent).toBe('Bloqueado');
      expect(tarjetasUsuario[2].querySelector('.text-bg-danger')).toBeNull();

      expect(elemento.querySelector('#panel-usuarios')!.textContent).toContain('Solo lectura');
      expect(elemento.querySelector('#panel-usuarios')!.textContent).not.toContain('usa Administración');
      expect(elemento.querySelectorAll('#panel-usuarios button').length).toBe(0);
    });

    it('le indica al ADMIN que los cambios se hacen en Administración', async () => {
      auth.esAdmin.set(true);
      await crear();
      await clic(pestana('Usuarios'));

      expect(elemento.querySelector('#panel-usuarios')!.textContent).toContain(
        'Solo lectura. Para cambiar cuentas usa Administración.',
      );
    });
  });

  it('ignora la confirmación del diálogo si no hay ninguno abierto', async () => {
    await crear();

    await fixture.componentInstance['confirmarDialogo']({ normaId: 2, motivo: MOTIVO });

    expect(moderacion.sancionarReporte).not.toHaveBeenCalled();
    expect(moderacion.banear).not.toHaveBeenCalled();
    expect(moderacion.restaurar).not.toHaveBeenCalled();
  });
});
