import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ConfirmacionService } from '../../core/services/confirmacion.service';
import { DialogoConfirmacion } from './dialogo-confirmacion';

describe('DialogoConfirmacion', () => {
  let fixture: ComponentFixture<DialogoConfirmacion>;
  let confirmacion: ConfirmacionService;
  let el: HTMLElement;

  const boton = (texto: string): HTMLButtonElement =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('.modal-footer button')).find((b) => b.textContent?.trim() === texto)!;

  beforeEach(() => {
    confirmacion = TestBed.inject(ConfirmacionService);
    fixture = TestBed.createComponent(DialogoConfirmacion);
    fixture.detectChanges();
    el = fixture.nativeElement;
  });

  it('no muestra nada mientras no haya una confirmación pendiente', () => {
    expect(el.querySelector('app-modal')).toBeNull();
  });

  it('muestra una acción peligrosa en rojo y resuelve true al confirmar', async () => {
    const respuesta = confirmacion.confirmar({
      titulo: 'Eliminar tema',
      mensaje: 'Vas a eliminar el tema.',
      textoConfirmar: 'Eliminar tema',
      peligro: true,
    });
    fixture.detectChanges();

    expect(el.querySelector('.modal-title')?.textContent?.trim()).toBe('Eliminar tema');
    expect(el.querySelector('.modal-title i')?.classList).toContain('bi-exclamation-triangle');
    expect(el.querySelector('.modal-body')?.textContent?.trim()).toBe('Vas a eliminar el tema.');
    expect(boton('Eliminar tema').classList).toContain('btn-danger');

    boton('Eliminar tema').click();
    fixture.detectChanges();

    expect(await respuesta).toBeTrue();
    expect(el.querySelector('app-modal')).toBeNull();
  });

  it('usa "Confirmar" y el botón primario si la acción no es peligrosa', async () => {
    const respuesta = confirmacion.confirmar({ titulo: 'Cerrar sesión', mensaje: '¿Quieres salir?' });
    fixture.detectChanges();

    expect(el.querySelector('.modal-title i')?.classList).toContain('bi-question-circle');
    expect(boton('Confirmar').classList).toContain('btn-primary');
    expect(boton('Confirmar').classList).not.toContain('btn-danger');

    boton('Cancelar').click();
    expect(await respuesta).toBeFalse();
  });

  it('resuelve false si la persona cierra el modal con la X', async () => {
    const respuesta = confirmacion.confirmar({ titulo: 'Eliminar comentario', mensaje: '¿Seguro?' });
    fixture.detectChanges();

    el.querySelector<HTMLButtonElement>('.btn-close')!.click();
    fixture.detectChanges();

    expect(await respuesta).toBeFalse();
    expect(el.querySelector('app-modal')).toBeNull();
  });
});
