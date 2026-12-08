import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ModeracionFacade } from '../../core/facades/moderacion.facade';
import { Norma } from '../../core/models/moderacion.model';
import { NORMAS_DTO } from '../../../testing/datos-prueba';
import { NormasPublicas } from './normas';

describe('NormasPublicas', () => {
  let fixture: ComponentFixture<NormasPublicas>;
  let el: HTMLElement;
  let normasActivas: WritableSignal<Norma[]>;

  beforeEach(async () => {
    normasActivas = signal<Norma[]>(NORMAS_DTO().filter((n) => n.activa));
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: ModeracionFacade, useValue: { normasActivas } }],
    });
    fixture = TestBed.createComponent(NormasPublicas);
    el = fixture.nativeElement;
    await fixture.whenStable();
  });

  const tarjetas = () => Array.from(el.querySelectorAll<HTMLElement>('.norma-card'));

  it('muestra una tarjeta por cada norma activa con su código, título y gravedad', () => {
    expect(tarjetas().length).toBe(2);
    const [respeto, spam] = tarjetas();
    expect(respeto.querySelector('.codigo-norma')!.textContent).toBe('N1');
    expect(respeto.querySelector('h2')!.textContent).toBe('Respeto');
    expect(respeto.textContent).toContain('Sin insultos ni ataques personales.');
    expect(respeto.querySelector('.gravedad')!.textContent).toBe('Gravedad alta');
    expect(respeto.querySelector('.gravedad')!.classList).toContain('gravedad-alta');
    expect(spam.querySelector('.gravedad')!.classList).toContain('gravedad-media');
    expect(el.textContent).not.toContain('Tema correcto');
  });

  it('se actualiza cuando cambian las normas activas', async () => {
    normasActivas.set([]);
    await fixture.whenStable();

    expect(tarjetas().length).toBe(0);
    expect(el.querySelector('a[href="/explorar"]')!.textContent).toContain('Ir a los temas');
  });
});
