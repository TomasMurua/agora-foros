import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NotificacionService } from '../../core/services/notificacion.service';
import { ContenedorAvisos } from './contenedor-avisos';

describe('ContenedorAvisos', () => {
  let fixture: ComponentFixture<ContenedorAvisos>;
  let notificaciones: NotificacionService;

  const avisos = (): HTMLElement[] => Array.from(fixture.nativeElement.querySelectorAll('.aviso'));

  beforeEach(() => {
    // Reloj falso: los avisos se cierran solos con setTimeout y no deben quedar pendientes.
    jasmine.clock().install();
    notificaciones = TestBed.inject(NotificacionService);
    fixture = TestBed.createComponent(ContenedorAvisos);
    fixture.detectChanges();
  });

  afterEach(() => jasmine.clock().uninstall());

  it('no dibuja avisos si no hay ninguno', () => {
    expect(avisos().length).toBe(0);
    expect(fixture.nativeElement.querySelector('.toast-container')).not.toBeNull();
  });

  it('dibuja cada aviso con el color y el ícono de su tipo', () => {
    notificaciones.exito('Tema publicado.');
    notificaciones.error('No se pudo guardar.');
    notificaciones.info('Ya reportaste este contenido.');
    fixture.detectChanges();

    const [exito, error, info] = avisos();
    expect(exito.classList).toContain('aviso-exito');
    expect(exito.textContent).toContain('Tema publicado.');
    expect(exito.querySelector('i')?.classList).toContain('bi-check-circle-fill');
    expect(error.classList).toContain('aviso-error');
    expect(error.querySelector('i')?.classList).toContain('bi-exclamation-octagon-fill');
    expect(info.classList).toContain('aviso-info');
    expect(info.querySelector('i')?.classList).toContain('bi-info-circle-fill');
  });

  it('cierra el aviso cuando la persona pulsa la X', () => {
    notificaciones.exito('Comentario publicado.');
    notificaciones.info('Otro aviso.');
    fixture.detectChanges();

    avisos()[0].querySelector<HTMLButtonElement>('button.btn-close')!.click();
    fixture.detectChanges();

    expect(avisos().length).toBe(1);
    expect(avisos()[0].textContent).toContain('Otro aviso.');
  });
});
