import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AdminFacade } from '../../core/facades/admin.facade';
import { exito, fallo } from '../../core/models/resultado.model';
import { NotificacionService } from '../../core/services/notificacion.service';
import { AdminLayout } from './admin-layout';

@Component({ template: '<p class="seccion-hija">Contenido de la sección</p>' })
class SeccionFalsa {}

describe('AdminLayout', () => {
  let admin: {
    usuariosCargados: ReturnType<typeof signal<boolean>>;
    resumen: ReturnType<typeof signal<{ total: number; activos: number; bloqueados: number; moderadores: number }>>;
    cargarUsuarios: jasmine.Spy;
  };

  beforeEach(() => {
    admin = {
      usuariosCargados: signal(false),
      resumen: signal({ total: 5, activos: 4, bloqueados: 1, moderadores: 2 }),
      cargarUsuarios: jasmine.createSpy('cargarUsuarios').and.resolveTo(exito('Cuentas actualizadas.')),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AdminFacade, useValue: admin },
        provideRouter([
          {
            path: 'admin',
            component: AdminLayout,
            children: [
              { path: 'usuarios', component: SeccionFalsa },
              { path: 'categorias', component: SeccionFalsa },
              { path: 'normas', component: SeccionFalsa },
              { path: 'sanciones', component: SeccionFalsa },
            ],
          },
          { path: 'sin-seccion', component: AdminLayout },
        ]),
      ],
    });
  });

  async function abrir(url: string): Promise<{ harness: RouterTestingHarness; elemento: HTMLElement }> {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, AdminLayout);
    harness.detectChanges();
    await harness.fixture.whenStable();
    return { harness, elemento: harness.routeNativeElement as HTMLElement };
  }

  const cifras = (elemento: HTMLElement) =>
    Array.from(elemento.querySelectorAll('.cifra span')).map((s) => s.textContent?.trim());

  it('muestra guiones en el resumen mientras las cuentas no están cargadas', async () => {
    const { elemento } = await abrir('/admin/usuarios');

    expect(cifras(elemento)).toEqual(['–', '–', '–', '–']);
    expect(elemento.querySelector('h1')?.textContent).toContain('Gestión del foro');
  });

  it('muestra las cifras del resumen cuando las cuentas ya están cargadas', async () => {
    const { harness, elemento } = await abrir('/admin/usuarios');

    admin.usuariosCargados.set(true);
    harness.detectChanges();

    expect(cifras(elemento)).toEqual(['5', '4', '1', '2']);
    const textos = Array.from(elemento.querySelectorAll('.cifra')).map((c) => c.textContent?.replace(/\s+/g, ' ').trim());
    expect(textos).toEqual(['5cuentas', '4activas', '1bloqueadas', '2en el equipo']);
  });

  it('no pide las cuentas en la sección de usuarios, que las carga con su propio spinner', async () => {
    await abrir('/admin/usuarios');

    expect(admin.cargarUsuarios).not.toHaveBeenCalled();
  });

  it('pide las cuentas cuando se entra directo a otra sección', async () => {
    await abrir('/admin/categorias');

    expect(admin.cargarUsuarios).toHaveBeenCalledTimes(1);
  });

  it('avisa si no se pudieron pedir las cuentas', async () => {
    admin.cargarUsuarios.and.resolveTo(fallo('No hay conexión con el servidor.'));

    await abrir('/admin/categorias');
    await Promise.resolve();

    const avisos = TestBed.inject(NotificacionService).avisos();
    expect(avisos.map((a) => [a.tipo, a.mensaje])).toEqual([['error', 'No hay conexión con el servidor.']]);
  });

  it('no vuelve a pedir las cuentas si ya estaban cargadas', async () => {
    admin.usuariosCargados.set(true);

    await abrir('/admin/normas');

    expect(admin.cargarUsuarios).not.toHaveBeenCalled();
  });

  it('pide las cuentas si se abre sin una sección hija', async () => {
    await abrir('/sin-seccion');

    expect(admin.cargarUsuarios).toHaveBeenCalledTimes(1);
  });

  it('muestra el menú de secciones y marca como activa la sección actual', async () => {
    const { elemento } = await abrir('/admin/normas');

    const enlaces = Array.from(elemento.querySelectorAll<HTMLAnchorElement>('nav a.pestana'));
    expect(enlaces.map((a) => a.textContent?.trim())).toEqual(['Usuarios', 'Categorías', 'Normas', 'Sanciones']);
    expect(enlaces.map((a) => a.getAttribute('href'))).toEqual([
      '/admin/usuarios',
      '/admin/categorias',
      '/admin/normas',
      '/admin/sanciones',
    ]);
    const activa = elemento.querySelector('nav a.activa');
    expect(activa?.textContent?.trim()).toBe('Normas');
    expect(activa?.getAttribute('aria-current')).toBe('page');
    expect(elemento.querySelectorAll('nav a.activa').length).toBe(1);
  });

  it('dibuja la sección hija dentro del router-outlet', async () => {
    const { elemento } = await abrir('/admin/sanciones');

    expect(elemento.querySelector('.seccion-hija')?.textContent).toContain('Contenido de la sección');
  });
});
