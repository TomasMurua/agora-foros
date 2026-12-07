import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EstadoVacio } from './estado-vacio';

@Component({
  imports: [EstadoVacio],
  template: `
    <app-estado-vacio [titulo]="titulo()" [texto]="texto()">
      <button type="button" class="accion">Publicar</button>
    </app-estado-vacio>
  `,
})
class Anfitrion {
  readonly titulo = signal('No hay temas');
  readonly texto = signal('');
}

describe('EstadoVacio', () => {
  it('muestra el título, la imagen por defecto y el contenido proyectado', () => {
    const fixture = TestBed.createComponent(Anfitrion);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('h3')?.textContent).toBe('No hay temas');
    expect(el.querySelector('img')?.getAttribute('src')).toBe('ilustraciones/vacio.svg');
    expect(el.querySelector('button.accion')?.textContent).toBe('Publicar');
  });

  it('muestra el texto solo cuando lo recibe', () => {
    const fixture = TestBed.createComponent(Anfitrion);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('p')).toBeNull();

    fixture.componentInstance.texto.set('Prueba con otras palabras.');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('p').textContent).toBe('Prueba con otras palabras.');
  });

  it('usa la imagen que recibe', () => {
    const fixture = TestBed.createComponent(EstadoVacio);
    fixture.componentRef.setInput('titulo', 'El tema no existe');
    fixture.componentRef.setInput('imagen', 'ilustraciones/no-encontrado.svg');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('img').getAttribute('src')).toBe('ilustraciones/no-encontrado.svg');
  });
});
