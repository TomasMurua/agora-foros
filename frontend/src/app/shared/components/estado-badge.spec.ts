import { TestBed } from '@angular/core/testing';
import { EstadoTema } from '../../core/models/foro.model';
import { EstadoBadge } from './estado-badge';

describe('EstadoBadge', () => {
  function badge(estado: EstadoTema): HTMLElement {
    const fixture = TestBed.createComponent(EstadoBadge);
    fixture.componentRef.setInput('estado', estado);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('span.badge');
  }

  it('muestra el tema abierto con candado abierto', () => {
    const el = badge('ABIERTO');

    expect(el.classList).toContain('estado-abierto');
    expect(el.querySelector('i')?.classList).toContain('bi-unlock');
    expect(el.textContent?.trim()).toBe('Abierto');
  });

  it('muestra el tema cerrado con candado', () => {
    const el = badge('CERRADO');

    expect(el.classList).toContain('estado-cerrado');
    expect(el.querySelector('i')?.classList).toContain('bi-lock');
    expect(el.textContent?.trim()).toBe('Cerrado');
  });

  it('muestra el tema baneado con el ícono de prohibido', () => {
    const el = badge('BANEADO');

    expect(el.classList).toContain('estado-baneado');
    expect(el.querySelector('i')?.classList).toContain('bi-slash-circle');
    expect(el.textContent?.trim()).toBe('Baneado');
  });
});
