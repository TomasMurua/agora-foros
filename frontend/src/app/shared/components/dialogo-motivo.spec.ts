import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NORMAS_DTO } from '../../../testing/datos-prueba';
import { DialogoMotivo } from './dialogo-motivo';

describe('DialogoMotivo', () => {
  let fixture: ComponentFixture<DialogoMotivo>;
  let el: HTMLElement;
  let confirmar: jasmine.Spy;
  let cancelar: jasmine.Spy;

  const MOTIVO_VALIDO = 'Publicidad repetida en varios temas';
  const normas = NORMAS_DTO().filter((n) => n.activa);

  const selector = (): HTMLSelectElement | null => el.querySelector('#dm-norma');
  const motivo = (): HTMLTextAreaElement => el.querySelector('#dm-motivo')!;
  const botonEnviar = (): HTMLButtonElement => el.querySelector('button[type="submit"]')!;
  const errores = (): string[] => Array.from(el.querySelectorAll('app-campo-error')).map((e) => e.textContent!.trim()).filter(Boolean);

  function crear(entradas: Record<string, unknown> = {}): void {
    fixture = TestBed.createComponent(DialogoMotivo);
    fixture.componentRef.setInput('titulo', 'Reportar tema');
    fixture.componentRef.setInput('normas', normas);
    for (const [nombre, valor] of Object.entries(entradas)) {
      fixture.componentRef.setInput(nombre, valor);
    }
    confirmar = jasmine.createSpy('confirmar');
    cancelar = jasmine.createSpy('cancelar');
    fixture.componentInstance.confirmar.subscribe(confirmar);
    fixture.componentInstance.cancelar.subscribe(cancelar);
    fixture.detectChanges();
    el = fixture.nativeElement;
  }

  function elegirNorma(indice: number): void {
    selector()!.selectedIndex = indice;
    selector()!.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  function escribirMotivo(texto: string): void {
    motivo().value = texto;
    motivo().dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function enviar(): void {
    botonEnviar().click();
    fixture.detectChanges();
  }

  it('muestra el título, la descripción, el contenido citado y las normas activas', () => {
    crear({ descripcion: 'Tu reporte llega al equipo de moderación.', contexto: 'Vendo cuentas' });

    expect(el.querySelector('.modal-title')?.textContent?.trim()).toBe('Reportar tema');
    expect(el.querySelector('.modal-title i')?.classList).toContain('bi-flag');
    expect(el.querySelector('.modal-body p')?.textContent).toBe('Tu reporte llega al equipo de moderación.');
    expect(el.querySelector('blockquote')?.textContent).toBe('Vendo cuentas');
    const opciones = Array.from(selector()!.options).map((o) => o.textContent!.trim());
    expect(opciones).toEqual(['Elige una norma', 'N1 · Respeto (gravedad alta)', 'N2 · Sin spam (gravedad media)']);
    expect(botonEnviar().textContent?.trim()).toBe('Enviar');
    expect(botonEnviar().classList).toContain('btn-primary');
  });

  it('omite la descripción y la cita cuando no las recibe', () => {
    crear();
    expect(el.querySelector('.modal-body p')).toBeNull();
    expect(el.querySelector('blockquote')).toBeNull();
  });

  it('exige elegir la norma y escribir un motivo de al menos 10 caracteres', () => {
    crear();
    escribirMotivo('corto');
    enviar();

    expect(confirmar).not.toHaveBeenCalled();
    expect(errores()).toEqual(['Elige la norma que se infringe.', 'Debe tener al menos 10 caracteres.']);
    expect(selector()?.classList).toContain('is-invalid');
    expect(motivo().classList).toContain('is-invalid');
    expect(botonEnviar().disabled).toBeTrue();
  });

  it('marca el motivo inválido apenas la persona lo toca', () => {
    crear();
    expect(motivo().classList).not.toContain('is-invalid');

    motivo().dispatchEvent(new Event('blur'));
    fixture.detectChanges();

    expect(motivo().classList).toContain('is-invalid');
    expect(errores()).toEqual(['Este campo es obligatorio.']);
  });

  it('emite la norma elegida y el motivo sin espacios sobrantes', () => {
    crear();
    elegirNorma(2);
    escribirMotivo(`  ${MOTIVO_VALIDO}  `);
    enviar();

    expect(confirmar).toHaveBeenCalledOnceWith({ normaId: 2, motivo: MOTIVO_VALIDO });
  });

  it('parte con la norma inicial ya elegida', () => {
    crear({ normaInicial: 1 });
    expect(selector()?.selectedIndex).toBe(1);

    escribirMotivo(MOTIVO_VALIDO);
    enviar();
    expect(confirmar).toHaveBeenCalledOnceWith({ normaId: 1, motivo: MOTIVO_VALIDO });
  });

  it('sin pedir norma (restaurar) solo exige el motivo y emite normaId null', () => {
    crear({ pedirNorma: false, etiquetaMotivo: 'Motivo de la restauración', textoConfirmar: 'Restaurar' });

    expect(selector()).toBeNull();
    expect(el.querySelector('label[for="dm-motivo"]')?.textContent).toBe('Motivo de la restauración');
    escribirMotivo(MOTIVO_VALIDO);
    enviar();

    expect(confirmar).toHaveBeenCalledOnceWith({ normaId: null, motivo: MOTIVO_VALIDO });
  });

  it('pinta en rojo el botón de una acción peligrosa', () => {
    crear({ peligro: true, textoConfirmar: 'Banear', icono: 'slash-circle', placeholder: 'Explica la sanción' });

    expect(botonEnviar().classList).toContain('btn-danger');
    expect(botonEnviar().textContent?.trim()).toBe('Banear');
    expect(motivo().placeholder).toBe('Explica la sanción');
    expect(el.querySelector('.modal-title i')?.classList).toContain('bi-slash-circle');
  });

  it('mientras está ocupado deshabilita el envío, muestra el spinner y no emite', () => {
    crear({ normaInicial: 1 });
    escribirMotivo(MOTIVO_VALIDO);
    fixture.componentRef.setInput('ocupado', true);
    fixture.detectChanges();

    expect(botonEnviar().disabled).toBeTrue();
    expect(botonEnviar().querySelector('.spinner-border')).not.toBeNull();

    // Aunque el botón esté deshabilitado, Enter en el formulario también envía.
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    expect(confirmar).not.toHaveBeenCalled();
  });

  it('emite cancelar con el botón Cancelar y con la X del modal', () => {
    crear();
    Array.from(el.querySelectorAll<HTMLButtonElement>('.modal-footer button')).find((b) => b.textContent?.trim() === 'Cancelar')!.click();
    el.querySelector<HTMLButtonElement>('.btn-close')!.click();

    expect(cancelar).toHaveBeenCalledTimes(2);
    expect(confirmar).not.toHaveBeenCalled();
  });
});
