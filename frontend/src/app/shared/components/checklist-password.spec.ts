import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { REGLAS_PASSWORD } from '../../core/validators/agora.validators';
import { ChecklistPassword } from './checklist-password';

/** Campo de contraseña con la lista de reglas, como en el registro y el cambio de clave. */
@Component({
  imports: [ReactiveFormsModule, ChecklistPassword],
  template: `
    <input type="password" [formControl]="control" />
    <app-checklist-password [control]="control" [nombreUsuario]="nombreUsuario()" />
  `,
})
class Anfitrion {
  control = new FormControl('');
  readonly nombreUsuario = signal('');
}

describe('ChecklistPassword', () => {
  let fixture: ComponentFixture<Anfitrion>;

  const items = (): HTMLLIElement[] => Array.from(fixture.nativeElement.querySelectorAll('li'));
  const item = (clave: string): HTMLLIElement => items()[REGLAS_PASSWORD.findIndex((r) => r.clave === clave)];
  const input = (): HTMLInputElement => fixture.nativeElement.querySelector('input');

  function escribir(texto: string): void {
    input().value = texto;
    input().dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  beforeEach(() => {
    fixture = TestBed.createComponent(Anfitrion);
    fixture.detectChanges();
  });

  it('lista todas las reglas como pendientes cuando no hay contraseña', () => {
    expect(items().length).toBe(REGLAS_PASSWORD.length);
    expect(items().map((li) => li.querySelector('span')?.textContent)).toEqual(REGLAS_PASSWORD.map((r) => r.mensaje));
    for (const li of items()) {
      expect(li.classList).not.toContain('cumple');
      expect(li.classList).not.toContain('falla');
      expect(li.textContent).toContain('(pendiente)');
    }
    expect(fixture.nativeElement.querySelector('ul').id).toBe('reglas-password');
  });

  it('marca en vivo las reglas que cumple y pinta en rojo las que faltan', () => {
    escribir('abcdefgh');

    expect(item('pwLongitud').classList).toContain('cumple');
    expect(item('pwMinuscula').classList).toContain('cumple');
    expect(item('pwMinuscula').querySelector('i')?.classList).toContain('bi-check-circle-fill');
    expect(item('pwMinuscula').textContent).toContain('(cumple)');
    expect(item('pwMayuscula').classList).toContain('falla');
    expect(item('pwMayuscula').querySelector('i')?.classList).toContain('bi-circle');
    expect(item('pwNumero').classList).toContain('falla');
  });

  it('con una contraseña segura cumple todas las reglas', () => {
    escribir('Clave#123');
    expect(items().every((li) => li.classList.contains('cumple'))).toBeTrue();
  });

  it('rechaza una contraseña que contiene el nombre de usuario', () => {
    fixture.componentInstance.nombreUsuario.set('camila.diaz');
    escribir('Camila.diaz#1');
    expect(item('pwContieneUsuario').classList).not.toContain('cumple');

    fixture.componentInstance.nombreUsuario.set('otro.usuario');
    fixture.detectChanges();
    expect(item('pwContieneUsuario').classList).toContain('cumple');
  });

  it('no pinta errores mientras el campo no se haya tocado', () => {
    const solo = TestBed.createComponent(ChecklistPassword);
    solo.componentRef.setInput('control', new FormControl('abc'));
    solo.componentRef.setInput('idLista', 'reglas-registro');
    solo.detectChanges();

    expect(solo.nativeElement.querySelector('ul').id).toBe('reglas-registro');
    expect(solo.nativeElement.querySelectorAll('li.falla').length).toBe(0);
    expect(solo.nativeElement.querySelectorAll('li.cumple').length).toBeGreaterThan(0);
  });

  it('sin control no marca reglas ni errores', () => {
    const solo = TestBed.createComponent(ChecklistPassword);
    solo.componentRef.setInput('control', null);
    solo.detectChanges();

    expect(solo.nativeElement.querySelectorAll('li.cumple, li.falla').length).toBe(0);
  });
});
