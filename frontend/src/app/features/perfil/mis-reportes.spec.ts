import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ModeracionFacade, ReporteDetallado } from '../../core/facades/moderacion.facade';
import { EstadoReporte } from '../../core/models/moderacion.model';
import { Resultado, exito, fallo } from '../../core/models/resultado.model';
import { ConfirmacionService } from '../../core/services/confirmacion.service';
import { NotificacionService } from '../../core/services/notificacion.service';
import { NORMAS_DTO } from '../../../testing/datos-prueba';
import { esperar } from '../../../testing/http-prueba';
import { MisReportes } from './mis-reportes';

describe('MisReportes', () => {
  let fixture: ComponentFixture<MisReportes>;
  let el: HTMLElement;
  let moderacion: { misReportes: WritableSignal<ReporteDetallado[]>; cargarMisReportes: jasmine.Spy; retirarReporte: jasmine.Spy };
  let confirmacion: jasmine.SpyObj<ConfirmacionService>;
  let notificaciones: jasmine.SpyObj<NotificacionService>;

  function detalle(id: number, estado: EstadoReporte, cambios: Partial<ReporteDetallado> = {}, resolucion: string | null = null): ReporteDetallado {
    return {
      reporte: {
        id,
        tipoContenido: 'TEMA',
        contenidoId: 2,
        normaId: 2,
        norma: 'N2 Sin spam',
        motivo: `Motivo del reporte ${id}`,
        reportanteId: 3,
        reportante: 'camila.diaz',
        estado,
        fechaCreacion: '2026-11-12T10:00:00',
        fechaResolucion: null,
        resueltoPor: null,
        resolucion,
      },
      norma: NORMAS_DTO()[1],
      tema: undefined,
      comentario: undefined,
      extracto: `Extracto del reporte ${id}`,
      temaId: 2,
      ...cambios,
    };
  }

  beforeEach(() => {
    moderacion = {
      misReportes: signal<ReporteDetallado[]>([]),
      cargarMisReportes: jasmine.createSpy('cargarMisReportes').and.resolveTo(exito('Reportes cargados.')),
      retirarReporte: jasmine.createSpy('retirarReporte').and.resolveTo(exito('Retiraste el reporte.')),
    };
    confirmacion = jasmine.createSpyObj<ConfirmacionService>('ConfirmacionService', ['confirmar']);
    confirmacion.confirmar.and.resolveTo(true);
    notificaciones = jasmine.createSpyObj<NotificacionService>('NotificacionService', ['exito', 'error', 'resultado']);
    notificaciones.resultado.and.callFake((r) => r.ok);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ModeracionFacade, useValue: moderacion },
        { provide: ConfirmacionService, useValue: confirmacion },
        { provide: NotificacionService, useValue: notificaciones },
      ],
    });
  });

  async function crear(): Promise<void> {
    fixture = TestBed.createComponent(MisReportes);
    el = fixture.nativeElement;
    await estabilizar();
  }

  async function estabilizar(): Promise<void> {
    await esperar();
    await fixture.whenStable();
  }

  const filas = () => Array.from(el.querySelectorAll<HTMLElement>('.fila'));
  const botonRetirar = (fila: HTMLElement) => fila.querySelector<HTMLButtonElement>('button');

  it('muestra el spinner mientras llegan los reportes', async () => {
    let responder!: (r: Resultado) => void;
    moderacion.cargarMisReportes.and.returnValue(new Promise<Resultado>((r) => (responder = r)));
    await crear();

    expect(el.querySelector('[role=status]')?.textContent).toContain('Cargando tus reportes');
    expect(el.querySelector('app-estado-vacio')).toBeNull();

    responder(exito('Reportes cargados.'));
    await estabilizar();
    expect(el.querySelector('.spinner-border')).toBeNull();
    expect(el.querySelector('app-estado-vacio')).not.toBeNull();
  });

  it('sin reportes muestra el estado vacío con el enlace a las normas', async () => {
    await crear();

    expect(moderacion.cargarMisReportes).toHaveBeenCalledTimes(1);
    expect(el.querySelector('.bajada-pagina')!.textContent).toContain('0 reportes enviados');
    const vacio = el.querySelector('app-estado-vacio')!;
    expect(vacio.textContent).toContain('No has enviado reportes');
    expect(vacio.querySelector('a')!.getAttribute('href')).toBe('/normas');
    expect(notificaciones.error).not.toHaveBeenCalled();
  });

  it('si la carga falla muestra el error del backend', async () => {
    moderacion.cargarMisReportes.and.resolveTo(fallo('No se pudo conectar con ms-moderacion.'));
    await crear();

    expect(notificaciones.error).toHaveBeenCalledOnceWith('No se pudo conectar con ms-moderacion.');
    expect(el.querySelector('app-estado-vacio')).not.toBeNull();
  });

  it('si ya hay reportes en la fachada los muestra sin esperar la carga', async () => {
    moderacion.cargarMisReportes.and.returnValue(new Promise<Resultado>(() => undefined));
    moderacion.misReportes.set([detalle(1, 'PENDIENTE')]);
    await crear();

    expect(filas().length).toBe(1);
    expect(el.querySelector('.bajada-pagina')!.textContent).toContain('1 reporte enviado');
  });

  it('muestra cada reporte con su estado, su norma y en qué quedó', async () => {
    moderacion.misReportes.set([
      detalle(1, 'PENDIENTE'),
      detalle(2, 'RESUELTO', {}, 'Se baneó el tema.'),
      detalle(3, 'DESCARTADO', { temaId: null, reporte: { ...detalle(3, 'DESCARTADO').reporte, tipoContenido: 'COMENTARIO', resolucion: 'No infringe las normas.' } }),
    ]);
    await crear();

    const [pendiente, resuelto, descartado] = filas();
    expect(filas().length).toBe(3);

    expect(pendiente.querySelector('a')!.getAttribute('href')).toBe('/temas/2');
    expect(pendiente.textContent).toContain('Tema');
    expect(pendiente.textContent).toContain('N2 Sin spam');
    expect(pendiente.textContent).toContain('Motivo del reporte 1');
    expect(pendiente.querySelector('.text-bg-warning')!.textContent).toBe('Pendiente');
    expect(pendiente.textContent).toContain('En revisión por el equipo de moderación.');
    expect(botonRetirar(pendiente)!.getAttribute('aria-label')).toBe('Retirar el reporte 1');

    expect(resuelto.querySelector('.text-bg-success')!.textContent).toBe('Resuelto');
    expect(resuelto.textContent).toContain('Se baneó el tema.');
    expect(botonRetirar(resuelto)).toBeNull();

    // Un comentario sin tema conocido se muestra sin enlace.
    expect(descartado.querySelector('a')).toBeNull();
    expect(descartado.textContent).toContain('Comentario');
    expect(descartado.querySelector('.text-bg-secondary')!.textContent).toBe('Descartado');
    expect(descartado.textContent).toContain('No infringe las normas.');
    expect(botonRetirar(descartado)).toBeNull();
  });

  describe('retirar un reporte', () => {
    beforeEach(async () => {
      moderacion.misReportes.set([detalle(1, 'PENDIENTE'), detalle(4, 'PENDIENTE')]);
      await crear();
    });

    it('pide confirmación, retira el reporte y muestra el resultado', async () => {
      botonRetirar(filas()[1])!.click();
      await estabilizar();

      expect(confirmacion.confirmar).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({ titulo: 'Retirar reporte', textoConfirmar: 'Retirar', peligro: true }),
      );
      expect(moderacion.retirarReporte).toHaveBeenCalledOnceWith(4);
      expect(notificaciones.resultado).toHaveBeenCalledOnceWith(jasmine.objectContaining({ ok: true, mensaje: 'Retiraste el reporte.' }));
    });

    it('si se cancela la confirmación no retira nada', async () => {
      confirmacion.confirmar.and.resolveTo(false);
      botonRetirar(filas()[0])!.click();
      await estabilizar();

      expect(moderacion.retirarReporte).not.toHaveBeenCalled();
      expect(notificaciones.resultado).not.toHaveBeenCalled();
    });

    it('si el backend falla muestra el error', async () => {
      moderacion.retirarReporte.and.resolveTo(fallo('El reporte ya fue revisado.'));
      botonRetirar(filas()[0])!.click();
      await estabilizar();

      expect(notificaciones.resultado).toHaveBeenCalledOnceWith(jasmine.objectContaining({ ok: false, mensaje: 'El reporte ya fue revisado.' }));
    });

    it('mientras retira deshabilita todos los botones y no retira otro reporte a la vez', async () => {
      let responder!: (r: Resultado) => void;
      moderacion.retirarReporte.and.returnValue(new Promise<Resultado>((r) => (responder = r)));
      botonRetirar(filas()[0])!.click();
      await estabilizar();

      expect(filas().every((f) => botonRetirar(f)!.disabled)).toBeTrue();
      expect(botonRetirar(filas()[0])!.getAttribute('aria-busy')).toBe('true');
      expect(botonRetirar(filas()[0])!.querySelector('.spinner-border')).not.toBeNull();
      expect(botonRetirar(filas()[1])!.querySelector('.spinner-border')).toBeNull();

      // Aunque el botón esté deshabilitado, una segunda llamada se ignora.
      await fixture.componentInstance['retirar'](detalle(4, 'PENDIENTE'));
      expect(moderacion.retirarReporte).toHaveBeenCalledOnceWith(1);

      responder(exito('Retiraste el reporte.'));
      await estabilizar();
      expect(filas().every((f) => !botonRetirar(f)!.disabled)).toBeTrue();
    });
  });
});
