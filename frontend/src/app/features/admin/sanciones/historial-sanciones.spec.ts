import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ModeracionFacade, SancionDetallada } from '../../../core/facades/moderacion.facade';
import { Resultado, exito, fallo } from '../../../core/models/resultado.model';
import { ConfirmacionService } from '../../../core/services/confirmacion.service';
import { NotificacionService } from '../../../core/services/notificacion.service';
import { NORMAS_DTO, sancionDto } from '../../../../testing/datos-prueba';
import { esperar } from '../../../../testing/http-prueba';
import { HistorialSanciones } from './historial-sanciones';

describe('HistorialSanciones', () => {
  let fixture: ComponentFixture<HistorialSanciones>;
  let elemento: HTMLElement;
  let sanciones: WritableSignal<SancionDetallada[]>;
  let moderacion: {
    sanciones: WritableSignal<SancionDetallada[]>;
    cargarPanel: jasmine.Spy;
    corregirSancion: jasmine.Spy;
    eliminarSancion: jasmine.Spy;
  };
  let notificaciones: NotificacionService;
  let confirmar: jasmine.Spy;

  /**
   * Tres sanciones: un baneo de tema con su norma, una restauración de
   * comentario sin norma y un baneo de comentario cuya norma ya no existe.
   */
  const historial = (): SancionDetallada[] => [
    {
      sancion: sancionDto(1),
      norma: NORMAS_DTO()[1],
      extracto: 'Vendo cuentas',
      temaId: 7,
    },
    {
      sancion: sancionDto(2, {
        accion: 'RESTAURAR',
        tipoContenido: 'COMENTARIO',
        contenidoId: 12,
        normaId: null,
        norma: null,
        motivo: 'El comentario no infringía las normas',
      }),
      norma: undefined,
      extracto: 'Muy buen aporte, gracias',
      temaId: 4,
    },
    {
      sancion: sancionDto(3, { tipoContenido: 'COMENTARIO', contenidoId: 30, normaId: 9, norma: 'N9 Antigua' }),
      norma: undefined,
      extracto: 'Contenido eliminado',
      temaId: null,
    },
  ];

  async function crear(): Promise<void> {
    fixture = TestBed.createComponent(HistorialSanciones);
    elemento = fixture.nativeElement;
    fixture.detectChanges();
    await estabilizar();
  }

  beforeEach(() => {
    sanciones = signal(historial());
    moderacion = {
      sanciones,
      cargarPanel: jasmine.createSpy('cargarPanel').and.resolveTo(exito('Panel actualizado.')),
      corregirSancion: jasmine.createSpy('corregirSancion').and.resolveTo(exito('El motivo de la sanción quedó corregido.')),
      eliminarSancion: jasmine.createSpy('eliminarSancion').and.resolveTo(exito('La sanción salió del historial.')),
    };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: ModeracionFacade, useValue: moderacion }],
    });
    notificaciones = TestBed.inject(NotificacionService);
    confirmar = spyOn(TestBed.inject(ConfirmacionService), 'confirmar').and.resolveTo(true);
  });

  // ---- Ayudantes ----

  const items = () => Array.from(elemento.querySelectorAll<HTMLElement>('ol.linea-tiempo > li'));
  const item = (extracto: string) => items().find((li) => li.querySelector('p.fw-semibold')?.textContent?.trim() === extracto)!;
  const botonFiltro = (texto: string) =>
    Array.from(elemento.querySelectorAll<HTMLButtonElement>('.btn-group button')).find((b) => b.textContent?.trim() === texto)!;
  const botonEn = (raiz: HTMLElement, texto: string) =>
    Array.from(raiz.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.includes(texto))!;
  const textoVacio = () => elemento.querySelector('app-estado-vacio h3')?.textContent?.trim();
  const ultimoAviso = () => notificaciones.avisos().at(-1);

  async function estabilizar(): Promise<void> {
    await esperar();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function clic(b: HTMLElement): Promise<void> {
    b.click();
    await estabilizar();
  }

  function escribir(campo: HTMLTextAreaElement, valor: string): void {
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  async function enviar(): Promise<void> {
    elemento.querySelector('ol form')!.dispatchEvent(new Event('submit'));
    await estabilizar();
  }

  function pendiente(espia: jasmine.Spy): (r: Resultado) => void {
    let resolver!: (r: Resultado) => void;
    espia.and.returnValue(new Promise<Resultado>((r) => (resolver = r)));
    return (r) => resolver(r);
  }

  // ---- Pruebas ----

  describe('carga', () => {
    it('muestra un spinner mientras pide el historial', async () => {
      const resolver = pendiente(moderacion.cargarPanel);
      await crear();

      expect(elemento.querySelector('[role="status"]')?.textContent).toContain('Cargando el historial...');
      expect(items().length).toBe(0);

      resolver(exito('Panel actualizado.'));
      await estabilizar();

      expect(elemento.querySelector('[role="status"]')).toBeNull();
      expect(items().length).toBe(3);
    });

    it('pide el panel de moderación una vez al abrir la página', async () => {
      await crear();

      expect(moderacion.cargarPanel).toHaveBeenCalledTimes(1);
    });

    it('muestra el error con un botón para reintentar y avisa del problema', async () => {
      moderacion.cargarPanel.and.resolveTo(fallo('No se pudo conectar con el servidor.'));
      await crear();

      expect(textoVacio()).toBe('No se pudo cargar el historial');
      expect(elemento.querySelector('app-estado-vacio')?.textContent).toContain('No se pudo conectar con el servidor.');
      expect(ultimoAviso()).toEqual(jasmine.objectContaining({ tipo: 'error', mensaje: 'No se pudo conectar con el servidor.' }));
      expect(items().length).toBe(0);

      moderacion.cargarPanel.and.resolveTo(exito('Panel actualizado.'));
      await clic(botonEn(elemento, 'Reintentar'));

      expect(moderacion.cargarPanel).toHaveBeenCalledTimes(2);
      expect(textoVacio()).toBeUndefined();
      expect(items().length).toBe(3);
    });

    it('muestra el estado vacío si no hay sanciones', async () => {
      sanciones.set([]);
      await crear();

      expect(textoVacio()).toBe('No hay sanciones con esos filtros');
    });
  });

  describe('lista', () => {
    beforeEach(crear);

    it('muestra un baneo de tema con su norma, la fecha y el enlace al tema', () => {
      const baneo = item('Vendo cuentas');
      const etiqueta = baneo.querySelector('.badge')!;

      expect(etiqueta.textContent!.trim()).toBe('Baneo');
      expect(etiqueta.classList).toContain('text-bg-danger');
      expect(baneo.textContent).toContain('Tema #7');
      expect(baneo.querySelector('.gravedad')!.textContent!.trim()).toBe('N2 · Sin spam');
      expect(baneo.querySelector('.gravedad')!.classList).toContain('gravedad-media');
      expect(baneo.querySelector('a')!.getAttribute('href')).toBe('/temas/7');
      expect(baneo.querySelector('time')!.getAttribute('datetime')).toBe('2026-11-21T10:00:00');
      expect(baneo.textContent).toContain('Venta de cuentas, prohibida por las normas');
      expect(baneo.textContent).toContain('moderador');
      expect(baneo.classList).not.toContain('restaurar');
    });

    it('muestra una restauración de comentario sin norma', () => {
      const restauracion = item('Muy buen aporte, gracias');
      const etiqueta = restauracion.querySelector('.badge')!;

      expect(restauracion.classList).toContain('restaurar');
      expect(etiqueta.textContent!.trim()).toBe('Restauración');
      expect(etiqueta.classList).toContain('text-bg-success');
      expect(restauracion.textContent).toContain('Comentario #12');
      expect(restauracion.querySelectorAll('.badge').length).toBe(2);
      expect(restauracion.querySelector('a')!.getAttribute('href')).toBe('/temas/4');
    });

    it('usa el texto guardado de la norma si ya no existe y no enlaza contenido borrado', () => {
      const borrado = item('Contenido eliminado');

      expect(borrado.querySelector('.gravedad')).toBeNull();
      expect(borrado.textContent).toContain('N9 Antigua');
      expect(borrado.querySelector('p.fw-semibold a')).toBeNull();
    });

    it('filtra por acción y por tipo de contenido', async () => {
      await clic(botonFiltro('Restauraciones'));
      expect(items().map((li) => li.querySelector('p.fw-semibold')!.textContent!.trim())).toEqual(['Muy buen aporte, gracias']);
      expect(botonFiltro('Restauraciones').getAttribute('aria-pressed')).toBe('true');
      expect(botonFiltro('Restauraciones').classList).toContain('active');
      expect(botonFiltro('Todas').getAttribute('aria-pressed')).toBe('false');

      await clic(botonFiltro('Baneos'));
      expect(items().length).toBe(2);

      await clic(botonFiltro('Comentarios'));
      expect(items().map((li) => li.querySelector('p.fw-semibold')!.textContent!.trim())).toEqual(['Contenido eliminado']);

      await clic(botonFiltro('Temas'));
      expect(items().map((li) => li.querySelector('p.fw-semibold')!.textContent!.trim())).toEqual(['Vendo cuentas']);

      await clic(botonFiltro('Todas'));
      await clic(botonFiltro('Todo'));
      expect(items().length).toBe(3);
    });

    it('muestra el estado vacío cuando ningún registro cumple los filtros', async () => {
      await clic(botonFiltro('Restauraciones'));
      await clic(botonFiltro('Temas'));

      expect(items().length).toBe(0);
      expect(textoVacio()).toBe('No hay sanciones con esos filtros');
    });
  });

  describe('corregir el motivo', () => {
    beforeEach(crear);

    const campoMotivo = () => elemento.querySelector<HTMLTextAreaElement>('#motivo-1')!;

    it('abre el formulario con el motivo actual', async () => {
      await clic(botonEn(item('Vendo cuentas'), 'Corregir motivo'));

      expect(campoMotivo().value).toBe('Venta de cuentas, prohibida por las normas');
      expect(item('Vendo cuentas').querySelector('label')!.textContent).toContain('Motivo corregido');
      expect(botonEn(item('Vendo cuentas'), 'Corregir motivo')).toBeUndefined();
      expect(elemento.querySelectorAll('ol form').length).toBe(1);
    });

    it('no guarda un motivo demasiado corto y muestra el error', async () => {
      await clic(botonEn(item('Vendo cuentas'), 'Corregir motivo'));
      escribir(campoMotivo(), 'Spam');
      await enviar();

      expect(moderacion.corregirSancion).not.toHaveBeenCalled();
      expect(campoMotivo().classList).toContain('is-invalid');
      expect(item('Vendo cuentas').querySelector('.invalid-feedback')!.textContent!.trim()).toBe('Debe tener al menos 10 caracteres.');
    });

    it('guarda el motivo corregido, avisa el éxito y cierra el formulario', async () => {
      await clic(botonEn(item('Vendo cuentas'), 'Corregir motivo'));
      escribir(campoMotivo(), 'Ofrecía cuentas robadas a la venta');
      await enviar();

      expect(moderacion.corregirSancion).toHaveBeenCalledOnceWith(1, 'Ofrecía cuentas robadas a la venta');
      expect(ultimoAviso()).toEqual(jasmine.objectContaining({ tipo: 'exito', mensaje: 'El motivo de la sanción quedó corregido.' }));
      expect(elemento.querySelector('ol form')).toBeNull();
    });

    it('deja el formulario abierto y muestra el error si el backend no guarda', async () => {
      moderacion.corregirSancion.and.resolveTo(fallo('La sanción no existe.'));
      await clic(botonEn(item('Vendo cuentas'), 'Corregir motivo'));
      escribir(campoMotivo(), 'Ofrecía cuentas robadas a la venta');
      await enviar();

      expect(ultimoAviso()).toEqual(jasmine.objectContaining({ tipo: 'error', mensaje: 'La sanción no existe.' }));
      expect(campoMotivo()).not.toBeNull();
    });

    it('deshabilita los botones y muestra un spinner mientras guarda', async () => {
      const resolver = pendiente(moderacion.corregirSancion);
      await clic(botonEn(item('Vendo cuentas'), 'Corregir motivo'));
      escribir(campoMotivo(), 'Ofrecía cuentas robadas a la venta');
      await enviar();

      const guardar = botonEn(item('Vendo cuentas'), 'Guardar');
      expect(guardar.disabled).toBeTrue();
      expect(guardar.querySelector('.spinner-border')).not.toBeNull();
      expect(botonEn(item('Vendo cuentas'), 'Cancelar').disabled).toBeTrue();
      expect(botonEn(item('Contenido eliminado'), 'Borrar del historial').disabled).toBeTrue();

      resolver(exito('El motivo de la sanción quedó corregido.'));
      await estabilizar();

      expect(botonEn(item('Contenido eliminado'), 'Borrar del historial').disabled).toBeFalse();
    });

    it('cancelar cierra el formulario sin guardar', async () => {
      await clic(botonEn(item('Vendo cuentas'), 'Corregir motivo'));
      await clic(botonEn(item('Vendo cuentas'), 'Cancelar'));

      expect(elemento.querySelector('ol form')).toBeNull();
      expect(moderacion.corregirSancion).not.toHaveBeenCalled();
    });
  });

  describe('borrar del historial', () => {
    beforeEach(crear);

    it('pide confirmación y borra el registro', async () => {
      await clic(botonEn(item('Vendo cuentas'), 'Borrar del historial'));

      expect(confirmar).toHaveBeenCalledOnceWith({
        titulo: 'Borrar del historial',
        mensaje: 'El registro sale del historial, pero el contenido queda como está: si estaba baneado, sigue baneado.',
        textoConfirmar: 'Borrar',
        peligro: true,
      });
      expect(moderacion.eliminarSancion).toHaveBeenCalledOnceWith(1);
      expect(ultimoAviso()).toEqual(jasmine.objectContaining({ tipo: 'exito', mensaje: 'La sanción salió del historial.' }));
    });

    it('no borra si se cancela la confirmación', async () => {
      confirmar.and.resolveTo(false);

      await clic(botonEn(item('Vendo cuentas'), 'Borrar del historial'));

      expect(moderacion.eliminarSancion).not.toHaveBeenCalled();
    });

    it('muestra el error si el backend no borra', async () => {
      moderacion.eliminarSancion.and.resolveTo(fallo('Solo un administrador puede hacer esto.'));

      await clic(botonEn(item('Vendo cuentas'), 'Borrar del historial'));

      expect(ultimoAviso()).toEqual(jasmine.objectContaining({ tipo: 'error', mensaje: 'Solo un administrador puede hacer esto.' }));
    });

    it('ignora otra acción mientras la anterior sigue en curso', async () => {
      const resolver = pendiente(moderacion.eliminarSancion);
      await clic(botonEn(item('Vendo cuentas'), 'Borrar del historial'));

      await fixture.componentInstance['eliminar'](3);

      expect(moderacion.eliminarSancion).toHaveBeenCalledOnceWith(1);
      resolver(exito('La sanción salió del historial.'));
      await estabilizar();
    });
  });
});
