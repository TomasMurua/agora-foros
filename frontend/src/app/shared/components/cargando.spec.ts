import { TestBed } from '@angular/core/testing';
import { Cargando } from './cargando';

describe('Cargando', () => {
  it('muestra el spinner con el texto por defecto', () => {
    const fixture = TestBed.createComponent(Cargando);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('[role="status"] .spinner-border')).not.toBeNull();
    expect(el.textContent?.trim()).toBe('Cargando...');
  });

  it('muestra el texto que recibe', () => {
    const fixture = TestBed.createComponent(Cargando);
    fixture.componentRef.setInput('texto', 'Cargando temas...');
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent.trim()).toBe('Cargando temas...');
  });
});
