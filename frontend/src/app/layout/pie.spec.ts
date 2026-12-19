import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthFacade } from '../core/facades/auth.facade';
import { Pie } from './pie';

describe('Pie', () => {
  let fixture: ComponentFixture<Pie>;
  let el: HTMLElement;
  let estaAutenticado: WritableSignal<boolean>;

  beforeEach(async () => {
    estaAutenticado = signal(false);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthFacade, useValue: { estaAutenticado } }],
    });
    fixture = TestBed.createComponent(Pie);
    el = fixture.nativeElement;
    await fixture.whenStable();
  });

  /** Enlaces de la columna "Tu cuenta". */
  function enlacesCuenta(): (string | null)[] {
    const titulo = Array.from(el.querySelectorAll('.pie-titulo')).find((h) => h.textContent === 'Tu cuenta')!;
    return Array.from(titulo.parentElement!.querySelectorAll('a')).map((a) => a.getAttribute('href'));
  }

  it('siempre muestra los enlaces para explorar y la nota de cómo funciona', () => {
    expect(el.querySelector('a[href="/explorar"]')!.textContent).toBe('Todos los temas');
    expect(el.querySelector('a[href="/normas"]')!.textContent).toBe('Normas del foro');
    expect(el.textContent).toContain('Lo que publicas queda guardado en Oracle.');
  });

  it('sin sesión ofrece iniciar sesión, crear cuenta y recuperar la contraseña', () => {
    expect(enlacesCuenta()).toEqual(['/iniciar-sesion', '/registro', '/recuperar-contrasena']);
  });

  it('con sesión muestra los accesos de la cuenta', async () => {
    estaAutenticado.set(true);
    await fixture.whenStable();

    expect(enlacesCuenta()).toEqual(['/perfil', '/mis-temas', '/mis-reportes', '/temas/nuevo']);
  });
});
