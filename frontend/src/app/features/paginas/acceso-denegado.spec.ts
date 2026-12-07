import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthFacade } from '../../core/facades/auth.facade';
import { Rol } from '../../core/models/usuario.model';
import { AccesoDenegado } from './acceso-denegado';

describe('AccesoDenegado', () => {
  let fixture: ComponentFixture<AccesoDenegado>;
  let el: HTMLElement;
  let rol: WritableSignal<Rol | null>;

  beforeEach(async () => {
    rol = signal<Rol | null>(null);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthFacade, useValue: { rol } }],
    });
    fixture = TestBed.createComponent(AccesoDenegado);
    el = fixture.nativeElement;
    await fixture.whenStable();
  });

  const bajada = () => el.querySelector('.bajada-pagina')!.textContent!.replace(/\s+/g, ' ').trim();

  it('muestra el error 403 con el enlace al inicio', () => {
    expect(el.querySelector('.codigo-error')!.textContent).toBe('403');
    expect(el.querySelector('a')!.getAttribute('href')).toBe('/');
  });

  it('sin sesión pide iniciar sesión con una cuenta que tenga permiso', () => {
    expect(bajada()).toBe('Inicia sesión con una cuenta que tenga permiso.');
  });

  for (const [valor, etiqueta] of [
    ['USUARIO', 'Usuario'],
    ['MODERADOR', 'Moderador'],
  ] as const) {
    it(`con sesión de ${valor} explica que la página es para otro rol`, async () => {
      rol.set(valor);
      await fixture.whenStable();

      expect(bajada()).toBe(`Tu cuenta tiene el rol ${etiqueta} y esta página es para otro rol.`);
    });
  }
});
