import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { TitleStrategy, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TituloAgora } from './titulo.strategy';

@Component({ template: '' })
class PaginaVacia {}

describe('TituloAgora', () => {
  let titulo: Title;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', component: PaginaVacia },
          { path: 'temas', component: PaginaVacia, title: 'Explorar temas' },
        ]),
        { provide: TitleStrategy, useClass: TituloAgora },
      ],
    });
    titulo = TestBed.inject(Title);
  });

  it('agrega el nombre del sitio al título de la ruta', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/temas');
    expect(titulo.getTitle()).toBe('Explorar temas | Ágora Foros');
  });

  it('usa solo el nombre del sitio si la ruta no tiene título', async () => {
    titulo.setTitle('Otro título');
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/');
    expect(titulo.getTitle()).toBe('Ágora Foros');
  });
});
