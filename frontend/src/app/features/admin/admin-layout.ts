import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AdminFacade } from '../../core/facades/admin.facade';
import { NotificacionService } from '../../core/services/notificacion.service';

/** Estructura común de las páginas de administración (título y menú de secciones). */
@Component({
  selector: 'app-admin-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <section class="cabecera-pagina cabecera-admin">
      <div class="container">
        <p class="eyebrow">Administración</p>
        <h1 class="titulo-pagina">Gestión del foro</h1>
        <div class="row g-2 mt-2 resumen-admin">
          @for (c of cifras; track c.clave) {
            <div class="col-6 col-md-3">
              <div class="cifra"><span>{{ admin.usuariosCargados() ? admin.resumen()[c.clave] : '–' }}</span>{{ c.texto }}</div>
            </div>
          }
        </div>
      </div>
    </section>
    <div class="container pb-5">
      <nav class="pestanas" aria-label="Secciones de administración">
        @for (s of secciones; track s.ruta) {
          <a class="pestana" [routerLink]="s.ruta" routerLinkActive="activa" ariaCurrentWhenActive="page">
            <i class="bi" [class]="'bi bi-' + s.icono" aria-hidden="true"></i>{{ s.nombre }}
          </a>
        }
      </nav>
      <router-outlet />
    </div>
  `,
})
export class AdminLayout implements OnInit {
  protected readonly admin = inject(AdminFacade);
  private readonly ruta = inject(ActivatedRoute);
  private readonly notificaciones = inject(NotificacionService);

  protected readonly cifras = [
    { clave: 'total', texto: 'cuentas' },
    { clave: 'activos', texto: 'activas' },
    { clave: 'bloqueados', texto: 'bloqueadas' },
    { clave: 'moderadores', texto: 'en el equipo' },
  ] as const;

  protected readonly secciones = [
    { ruta: 'usuarios', nombre: 'Usuarios', icono: 'people' },
    { ruta: 'categorias', nombre: 'Categorías', icono: 'grid' },
    { ruta: 'normas', nombre: 'Normas', icono: 'journal-check' },
    { ruta: 'sanciones', nombre: 'Sanciones', icono: 'clock-history' },
  ];

  ngOnInit(): void {
    // El resumen de la cabecera sale de las cuentas. La página de usuarios las pide
    // con su propio spinner; si se entra directo a otra sección, se piden aquí.
    const enUsuarios = this.ruta.snapshot.firstChild?.routeConfig?.path === 'usuarios';
    if (!enUsuarios && !this.admin.usuariosCargados()) {
      void this.admin.cargarUsuarios().then((resultado) => {
        if (!resultado.ok) {
          this.notificaciones.error(resultado.mensaje);
        }
      });
    }
  }
}
