import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { CampoError } from './campo-error';

/** Campo de texto con su mensaje de error, como lo usan los formularios de la aplicación. */
@Component({
  imports: [ReactiveFormsModule, CampoError],
  template: `
    <input [formControl]="control" />
    <app-campo-error [control]="control" [enviado]="enviado()" [mensajes]="mensajes()" [idError]="idError()" />
  `,
})
class Anfitrion {
  control = new FormControl('', [Validators.required, Validators.minLength(5)]);
  readonly enviado = signal(false);
  readonly mensajes = signal<Record<string, string>>({});
  readonly idError = signal<string | null>(null);
}

describe('CampoError', () => {
  let fixture: ComponentFixture<Anfitrion>;
  let anfitrion: Anfitrion;

  const alerta = (): HTMLElement | null => fixture.nativeElement.querySelector('[role="alert"]');
  const input = (): HTMLInputElement => fixture.nativeElement.querySelector('input');

  function escribir(texto: string): void {
    input().value = texto;
    input().dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  beforeEach(() => {
    fixture = TestBed.createComponent(Anfitrion);
    anfitrion = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('espera a que la persona salga del campo antes de mostrar el error', () => {
    expect(alerta()).toBeNull();

    input().dispatchEvent(new Event('blur'));
    fixture.detectChanges();

    expect(alerta()?.textContent?.trim()).toBe('Este campo es obligatorio.');
  });

  it('muestra el error sin tocar el campo cuando ya se intentó enviar', () => {
    escribir('abc');
    expect(alerta()).toBeNull();

    anfitrion.enviado.set(true);
    fixture.detectChanges();

    expect(alerta()?.textContent?.trim()).toBe('Debe tener al menos 5 caracteres.');
  });

  it('desaparece cuando el valor pasa a ser válido', () => {
    anfitrion.enviado.set(true);
    fixture.detectChanges();
    expect(alerta()).not.toBeNull();

    escribir('Un texto válido');
    expect(alerta()).toBeNull();
  });

  it('usa el mensaje propio del campo y el id recibido', () => {
    anfitrion.mensajes.set({ required: 'Elige la categoría del tema.' });
    anfitrion.idError.set('error-categoria');
    anfitrion.enviado.set(true);
    fixture.detectChanges();

    expect(alerta()?.textContent?.trim()).toBe('Elige la categoría del tema.');
    expect(alerta()?.id).toBe('error-categoria');
  });

  it('no muestra nada si no recibe control', () => {
    const solo = TestBed.createComponent(CampoError);
    solo.componentRef.setInput('control', null);
    solo.componentRef.setInput('enviado', true);
    solo.detectChanges();

    expect(solo.nativeElement.querySelector('[role="alert"]')).toBeNull();
  });
});
