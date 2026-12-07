import { Component, input } from '@angular/core';

/** Componente de presentación: spinner de Bootstrap con un texto mientras llegan los datos del backend. */
@Component({
  selector: 'app-cargando',
  template: `
    <div class="d-flex flex-column align-items-center justify-content-center gap-2 py-5 texto-suave" role="status">
      <span class="spinner-border text-primary" aria-hidden="true"></span>
      <span>{{ texto() }}</span>
    </div>
  `,
})
export class Cargando {
  readonly texto = input('Cargando...');
}
