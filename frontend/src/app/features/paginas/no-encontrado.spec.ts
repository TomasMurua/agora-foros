import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NoEncontrado } from './no-encontrado';

describe('NoEncontrado', () => {
  it('muestra el error 404 con enlaces al inicio y a explorar', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(NoEncontrado);
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('.codigo-error')!.textContent).toBe('404');
    expect(el.querySelector('h1')!.textContent).toBe('Esta página no está en la plaza');
    const enlaces = Array.from(el.querySelectorAll('a')).map((a) => [a.textContent!.trim(), a.getAttribute('href')]);
    expect(enlaces).toEqual([
      ['Volver al inicio', '/'],
      ['Explorar temas', '/explorar'],
    ]);
  });
});
