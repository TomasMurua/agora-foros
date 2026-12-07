import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Avatar } from './avatar';

describe('Avatar', () => {
  let fixture: ComponentFixture<Avatar>;

  const circulo = (): HTMLElement => fixture.nativeElement.querySelector('span.avatar');

  function crear(entradas: Record<string, unknown> = {}): void {
    fixture = TestBed.createComponent(Avatar);
    for (const [nombre, valor] of Object.entries(entradas)) {
      fixture.componentRef.setInput(nombre, valor);
    }
    fixture.detectChanges();
  }

  it('usa la primera letra del nombre y del apellido', () => {
    crear({ nombre: 'Camila Díaz' });
    expect(circulo().textContent?.trim()).toBe('CD');
  });

  it('separa el nombre de usuario por punto o guion bajo', () => {
    crear({ nombre: 'matias.soto' });
    expect(circulo().textContent?.trim()).toBe('MS');

    fixture.componentRef.setInput('nombre', 'fer_lagos');
    fixture.detectChanges();
    expect(circulo().textContent?.trim()).toBe('FL');
  });

  it('con una sola palabra usa sus dos primeras letras en mayúscula', () => {
    crear({ nombre: 'admin' });
    expect(circulo().textContent?.trim()).toBe('AD');
  });

  it('muestra "?" si no hay nombre', () => {
    crear({ nombre: '' });
    expect(circulo().textContent?.trim()).toBe('?');
  });

  it('aplica el tamaño, el color y el título recibidos', () => {
    crear({ nombre: 'Camila Díaz', color: '#b4472a', tamano: 'lg' });

    expect(circulo().classList).toContain('avatar-lg');
    expect(circulo().style.backgroundColor).toBe('rgb(180, 71, 42)');
    expect(circulo().getAttribute('title')).toBe('Camila Díaz');
  });

  it('usa el gris por defecto y el tamaño mediano si no recibe color', () => {
    crear({ nombre: 'camila.diaz' });

    expect(circulo().classList).toContain('avatar-md');
    expect(circulo().style.backgroundColor).toBe('rgb(122, 127, 135)');
  });
});
