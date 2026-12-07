import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Modal } from './modal';

@Component({
  imports: [Modal],
  template: `
    <app-modal [titulo]="titulo()" [icono]="icono()" [grande]="grande()" (cerrar)="cierres = cierres + 1">
      <div class="modal-body"><p class="proyectado">Contenido del modal</p></div>
    </app-modal>
  `,
})
class Anfitrion {
  readonly titulo = signal('Eliminar tema');
  readonly icono = signal('');
  readonly grande = signal(false);
  cierres = 0;
}

describe('Modal', () => {
  let fixture: ComponentFixture<Anfitrion>;
  let el: HTMLElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(Anfitrion);
    fixture.detectChanges();
    el = fixture.nativeElement;
  });

  it('muestra el título, el contenido proyectado y el fondo oscuro', () => {
    expect(el.querySelector('.modal-backdrop')).not.toBeNull();
    expect(el.querySelector('.modal-title')?.textContent?.trim()).toBe('Eliminar tema');
    expect(el.querySelector('.modal-content .proyectado')?.textContent).toBe('Contenido del modal');
  });

  it('enlaza el diálogo con su título para los lectores de pantalla', () => {
    const dialogo = el.querySelector('[role="dialog"]')!;
    const titulo = el.querySelector('.modal-title')!;

    expect(dialogo.getAttribute('aria-modal')).toBe('true');
    expect(titulo.id).toMatch(/^modal-titulo-\d+$/);
    expect(dialogo.getAttribute('aria-labelledby')).toBe(titulo.id);
  });

  it('muestra el ícono solo cuando lo recibe y agranda el diálogo si se pide', () => {
    expect(el.querySelector('.modal-title i')).toBeNull();
    expect(el.querySelector('.modal-dialog')?.classList).not.toContain('modal-lg');

    fixture.componentInstance.icono.set('flag');
    fixture.componentInstance.grande.set(true);
    fixture.detectChanges();

    expect(el.querySelector('.modal-title i')?.classList).toContain('bi-flag');
    expect(el.querySelector('.modal-dialog')?.classList).toContain('modal-lg');
  });

  it('avisa que se cierra con el botón de la cabecera', () => {
    el.querySelector<HTMLButtonElement>('.btn-close')!.click();
    expect(fixture.componentInstance.cierres).toBe(1);
  });

  it('avisa que se cierra al hacer clic en el fondo, pero no dentro del contenido', () => {
    el.querySelector<HTMLElement>('.proyectado')!.click();
    expect(fixture.componentInstance.cierres).toBe(0);

    el.querySelector<HTMLElement>('.modal')!.click();
    expect(fixture.componentInstance.cierres).toBe(1);
  });

  it('avisa que se cierra con la tecla Escape', () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(fixture.componentInstance.cierres).toBe(1);
  });
});
