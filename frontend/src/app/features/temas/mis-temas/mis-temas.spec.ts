import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ForoFacade } from '../../../core/facades/foro.facade';
import { Categoria, ResumenTema, Tema } from '../../../core/models/foro.model';
import { Resultado, exito, fallo } from '../../../core/models/resultado.model';
import { ConfirmacionService } from '../../../core/services/confirmacion.service';
import { NotificacionService } from '../../../core/services/notificacion.service';
import { temaDto } from '../../../../testing/datos-prueba';
import { esperar } from '../../../../testing/http-prueba';
import { MisTemas } from './mis-temas';

describe('MisTemas', () => {
  let fixture: ComponentFixture<MisTemas>;
  let el: HTMLElement;
  let notificaciones: NotificacionService;

  const categoria: Categoria = {
    id: 1,
    nombre: 'Tecnología y Programación',
    descripcion: '',
    icono: 'cpu',
    cantidadTemas: 2,
    fechaCreacion: '2026-11-01T09:00:00',
  };
  const resumen = (tema: Tema): ResumenTema => ({ tema, categoria, comentarios: tema.cantidadComentarios });

  const foro = {
    listo: signal(true),
    misTemas: signal<ResumenTema[]>([]),
    puedeEditarTema: (t: Tema) => t.estado !== 'BANEADO',
    puedeCambiarEstado: (t: Tema) => t.estado !== 'BANEADO',
    alternarEstadoTema: jasmine.createSpy('alternarEstadoTema'),
    eliminarTema: jasmine.createSpy('eliminarTema'),
  };
  const confirmacion = { confirmar: jasmine.createSpy('confirmar') };

  const filas = (): HTMLElement[] => Array.from(el.querySelectorAll('.fila'));
  const boton = (etiqueta: string): HTMLButtonElement => el.querySelector(`button[aria-label="${etiqueta}"]`)!;

  /** Promesa que la prueba resuelve cuando quiere, para ver la pantalla mientras ms-foro responde. */
  function pendiente<T>(): { promesa: Promise<T>; resolver: (valor: T) => void } {
    let resolver!: (valor: T) => void;
    const promesa = new Promise<T>((r) => (resolver = r));
    return { promesa, resolver };
  }

  async function estabilizar(): Promise<void> {
    await esperar();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    foro.listo.set(true);
    foro.misTemas.set([
      resumen(temaDto(1, { vistas: 1000, cantidadComentarios: 2 })),
      resumen(temaDto(3, { estado: 'CERRADO', vistas: 30 })),
      resumen(temaDto(7, { estado: 'BANEADO', titulo: 'Vendo cuentas', vistas: 5 })),
    ]);
    foro.alternarEstadoTema.and.resolveTo(exito('El tema quedó cerrado.'));
    foro.eliminarTema.and.resolveTo(exito('Tema eliminado.'));
    confirmacion.confirmar.and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ForoFacade, useValue: foro },
        { provide: ConfirmacionService, useValue: confirmacion },
      ],
    });
    notificaciones = TestBed.inject(NotificacionService);
    spyOn(notificaciones, 'resultado').and.callThrough();
    fixture = TestBed.createComponent(MisTemas);
    fixture.detectChanges();
    el = fixture.nativeElement;
  });

  afterEach(() => {
    foro.alternarEstadoTema.calls.reset();
    foro.eliminarTema.calls.reset();
    confirmacion.confirmar.calls.reset();
  });

  it('muestra el spinner y oculta el resumen mientras cargan los temas', () => {
    foro.listo.set(false);
    fixture.detectChanges();

    expect(el.querySelector('app-cargando')?.textContent?.trim()).toBe('Cargando tus temas...');
    expect(el.querySelector('.bajada-pagina')).toBeNull();
  });

  it('resume cuántos temas publicó y cuántas vistas suman', () => {
    expect(el.querySelector('.bajada-pagina')?.textContent?.trim()).toBe('3 temas publicados · 1.035 vistas en total');
  });

  it('lista cada tema con su enlace, categoría, estado y contadores', () => {
    expect(filas().length).toBe(3);
    const primera = filas()[0];
    expect(primera.querySelector('a.fw-semibold')?.getAttribute('href')).toBe('/temas/1');
    expect(primera.querySelector('.small.texto-suave')?.textContent).toContain('Tecnología y Programación');
    expect(primera.querySelector('app-estado-badge')?.textContent?.trim()).toBe('Abierto');
    expect(primera.textContent).toContain('1000');
  });

  it('solo ofrece editar y cerrar o reabrir los temas que no están baneados', () => {
    expect(el.querySelector('a[aria-label="Editar Tema de prueba 1"]')?.getAttribute('href')).toBe('/temas/1/editar');
    expect(boton('Cerrar Tema de prueba 1').querySelector('i')?.classList).toContain('bi-lock');
    expect(boton('Reabrir Tema de prueba 3').querySelector('i')?.classList).toContain('bi-unlock');
    expect(el.querySelector('[aria-label="Editar Vendo cuentas"]')).toBeNull();
    expect(el.querySelector('[aria-label="Cerrar Vendo cuentas"]')).toBeNull();
    expect(boton('Eliminar Vendo cuentas')).not.toBeNull();
  });

  it('cuando no hay temas invita a publicar el primero', () => {
    foro.misTemas.set([]);
    fixture.detectChanges();

    expect(el.querySelector('app-estado-vacio h3')?.textContent).toBe('Todavía no publicas temas');
    expect(el.querySelector('.bajada-pagina')?.textContent?.trim()).toBe('0 temas publicados · 0 vistas en total');
  });

  it('cerrar un tema llama a la fachada y muestra el aviso de éxito', async () => {
    boton('Cerrar Tema de prueba 1').click();
    await estabilizar();

    expect(foro.alternarEstadoTema).toHaveBeenCalledOnceWith(1);
    expect(notificaciones.resultado).toHaveBeenCalledWith(exito('El tema quedó cerrado.'));
    expect(notificaciones.avisos().map((a) => a.tipo)).toEqual(['exito']);
  });

  it('deshabilita los botones mientras ms-foro responde y no repite la operación', async () => {
    const respuesta = pendiente<Resultado<Tema>>();
    foro.alternarEstadoTema.and.returnValue(respuesta.promesa);

    boton('Reabrir Tema de prueba 3').click();
    fixture.detectChanges();
    expect(boton('Reabrir Tema de prueba 3').disabled).toBeTrue();
    expect(boton('Eliminar Tema de prueba 1').disabled).toBeTrue();

    // Un segundo intento mientras espera no hace nada.
    const componente = fixture.componentInstance;
    await componente['alternar'](temaDto(1));
    await componente['eliminar'](temaDto(1));
    expect(foro.alternarEstadoTema).toHaveBeenCalledTimes(1);
    expect(confirmacion.confirmar).not.toHaveBeenCalled();

    respuesta.resolver(exito('El tema quedó abierto.'));
    await estabilizar();
    expect(boton('Reabrir Tema de prueba 3').disabled).toBeFalse();
  });

  it('muestra el error de ms-foro si no puede cambiar el estado', async () => {
    foro.alternarEstadoTema.and.resolveTo(fallo('No tienes permiso para cerrar este tema.'));

    boton('Cerrar Tema de prueba 1').click();
    await estabilizar();

    expect(notificaciones.avisos()).toEqual([jasmine.objectContaining({ tipo: 'error', mensaje: 'No tienes permiso para cerrar este tema.' })]);
    expect(boton('Cerrar Tema de prueba 1').disabled).toBeFalse();
  });

  it('pide confirmación antes de eliminar y elimina si la persona acepta', async () => {
    boton('Eliminar Tema de prueba 3').click();
    await estabilizar();

    expect(confirmacion.confirmar).toHaveBeenCalledOnceWith({
      titulo: 'Eliminar tema',
      mensaje: 'Vas a eliminar "Tema de prueba 3" y todos sus comentarios. Esta acción no se puede deshacer.',
      textoConfirmar: 'Eliminar tema',
      peligro: true,
    });
    expect(foro.eliminarTema).toHaveBeenCalledOnceWith(3);
    expect(notificaciones.avisos()[0]).toEqual(jasmine.objectContaining({ tipo: 'exito', mensaje: 'Tema eliminado.' }));
  });

  it('no elimina nada si la persona cancela', async () => {
    confirmacion.confirmar.and.resolveTo(false);

    boton('Eliminar Tema de prueba 1').click();
    await estabilizar();

    expect(foro.eliminarTema).not.toHaveBeenCalled();
    expect(notificaciones.resultado).not.toHaveBeenCalled();
  });
});
