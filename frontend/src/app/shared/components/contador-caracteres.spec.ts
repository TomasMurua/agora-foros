import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ContadorCaracteres } from './contador-caracteres';

/** Área de texto con su contador, como en los formularios de temas y comentarios. */
@Component({
  imports: [ReactiveFormsModule, ContadorCaracteres],
  template: `
    <textarea [formControl]="control"></textarea>
    <app-contador-caracteres [control]="control" [maximo]="maximo()" [alerta]="alerta()" />
  `,
})
class Anfitrion {
  control = new FormControl('hola');
  readonly maximo = signal(100);
  readonly alerta = signal(30);
}

describe('ContadorCaracteres', () => {
  let fixture: ComponentFixture<Anfitrion>;

  const contador = (): HTMLElement => fixture.nativeElement.querySelector('small.contador');

  function escribir(texto: string): void {
    const area: HTMLTextAreaElement = fixture.nativeElement.querySelector('textarea');
    area.value = texto;
    area.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  beforeEach(() => {
    fixture = TestBed.createComponent(Anfitrion);
    fixture.detectChanges();
  });

  it('muestra los caracteres disponibles sin alerta cuando sobra espacio', () => {
    expect(contador().textContent?.trim()).toBe('96 caracteres disponibles');
    expect(contador().classList).not.toContain('contador-alerta');
    expect(contador().classList).not.toContain('text-danger');
  });

  it('se actualiza mientras la persona escribe y avisa cuando queda poco', () => {
    fixture.componentInstance.maximo.set(50);
    fixture.componentInstance.alerta.set(10);
    escribir('x'.repeat(45));

    expect(contador().textContent?.trim()).toBe('5 caracteres disponibles');
    expect(contador().classList).toContain('contador-alerta');
  });

  it('avisa en rojo cuántos caracteres sobran', () => {
    fixture.componentInstance.maximo.set(10);
    escribir('x'.repeat(12));

    expect(contador().textContent?.trim()).toBe('2 caracteres de más');
    expect(contador().classList).toContain('text-danger');
    expect(contador().classList).not.toContain('contador-alerta');
  });

  it('cuenta como vacío un control nulo o sin valor', () => {
    const solo = TestBed.createComponent(ContadorCaracteres);
    solo.componentRef.setInput('control', null);
    solo.componentRef.setInput('maximo', 300);
    solo.detectChanges();
    expect(solo.nativeElement.textContent.trim()).toBe('300 caracteres disponibles');

    solo.componentRef.setInput('control', new FormControl(null));
    solo.detectChanges();
    expect(solo.nativeElement.textContent.trim()).toBe('300 caracteres disponibles');
  });
});
