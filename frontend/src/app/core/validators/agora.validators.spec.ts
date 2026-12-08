import { FormControl, FormGroup } from '@angular/forms';
import {
  camposIguales,
  codigoVerificacion,
  correoValido,
  mensajeDeError,
  nombrePersonaValido,
  nombreUsuarioValido,
  passwordSegura,
  sinSoloEspacios,
  valorUnico,
} from './agora.validators';

describe('Validadores de Ágora', () => {
  describe('passwordSegura', () => {
    const validar = (valor: string, usuario = '') => passwordSegura(() => usuario)(new FormControl(valor));

    it('acepta una contraseña que cumple todas las reglas', () => {
      expect(validar('Agora2026!')).toBeNull();
    });

    it('no valida un campo vacío (eso lo hace required)', () => {
      expect(validar('')).toBeNull();
    });

    it('marca cada regla incumplida con su propia clave', () => {
      const errores = validar('abc');
      expect(errores).toEqual(
        jasmine.objectContaining({ pwLongitud: true, pwMayuscula: true, pwNumero: true, pwEspecial: true }),
      );
      expect(errores?.['pwMinuscula']).toBeUndefined();
    });

    it('rechaza más de 20 caracteres', () => {
      expect(validar('Aa1!aaaaaaaaaaaaaaaaaaaa')?.['pwLongitud']).toBe(true);
    });

    it('exige minúscula', () => {
      expect(validar('AGORA2026!')?.['pwMinuscula']).toBe(true);
    });

    it('rechaza espacios', () => {
      expect(validar('Agora 2026!')?.['pwSinEspacios']).toBe(true);
    });

    it('rechaza contraseñas que contienen el nombre de usuario, sin importar mayúsculas', () => {
      expect(validar('Camila.Diaz1!', 'camila.diaz')?.['pwContieneUsuario']).toBe(true);
      expect(validar('Agora2026!', 'camila.diaz')).toBeNull();
    });
  });

  describe('camposIguales', () => {
    const crearGrupo = (a: string, b: string) =>
      new FormGroup(
        { password: new FormControl(a), confirmacion: new FormControl(b) },
        { validators: camposIguales('password', 'confirmacion') },
      );

    it('marca el grupo y la confirmación cuando no coinciden', () => {
      const grupo = crearGrupo('Agora2026!', 'Agora2026?');
      expect(grupo.errors).toEqual({ noCoincide: true });
      expect(grupo.controls.confirmacion.errors).toEqual({ noCoincide: true });
    });

    it('limpia el error cuando vuelven a coincidir', () => {
      const grupo = crearGrupo('Agora2026!', 'otra');
      grupo.controls.confirmacion.setValue('Agora2026!');
      expect(grupo.errors).toBeNull();
      expect(grupo.controls.confirmacion.errors).toBeNull();
    });
  });

  it('correoValido exige nombre@dominio.ext', () => {
    expect(correoValido(new FormControl('camila.diaz@correo.cl'))).toBeNull();
    expect(correoValido(new FormControl('camila@correo'))).toEqual({ correo: true });
    expect(correoValido(new FormControl('sin-arroba.cl'))).toEqual({ correo: true });
  });

  it('nombreUsuarioValido acepta minúsculas, números, punto y guion bajo (3 a 30)', () => {
    expect(nombreUsuarioValido(new FormControl('matias.soto_2'))).toBeNull();
    expect(nombreUsuarioValido(new FormControl('Matias'))).toEqual({ nombreUsuario: true });
    expect(nombreUsuarioValido(new FormControl('ab'))).toEqual({ nombreUsuario: true });
    expect(nombreUsuarioValido(new FormControl('con espacio'))).toEqual({ nombreUsuario: true });
  });

  it('nombrePersonaValido acepta letras con tilde y espacios', () => {
    expect(nombrePersonaValido(new FormControl('Matías Núñez'))).toBeNull();
    expect(nombrePersonaValido(new FormControl('R2D2'))).toEqual({ nombrePersona: true });
    expect(nombrePersonaValido(new FormControl('A'))).toEqual({ nombrePersona: true });
  });

  it('sinSoloEspacios rechaza textos en blanco', () => {
    expect(sinSoloEspacios(new FormControl('   '))).toEqual({ soloEspacios: true });
    expect(sinSoloEspacios(new FormControl(' hola '))).toBeNull();
  });

  it('valorUnico usa la función que entrega la fachada', () => {
    const validador = valorUnico((v) => ['admin', 'moderador'].includes(v));
    expect(validador(new FormControl('admin'))).toEqual({ yaExiste: true });
    expect(validador(new FormControl('nuevo.usuario'))).toBeNull();
  });

  it('codigoVerificacion exige 6 dígitos', () => {
    expect(codigoVerificacion(new FormControl('123456'))).toBeNull();
    expect(codigoVerificacion(new FormControl('12345a'))).toEqual({ codigo: true });
  });

  it('mensajeDeError entrega mensajes en español', () => {
    expect(mensajeDeError('required', true)).toBe('Este campo es obligatorio.');
    expect(mensajeDeError('minlength', { requiredLength: 5 })).toBe('Debe tener al menos 5 caracteres.');
    expect(mensajeDeError('pwMayuscula', true)).toContain('mayúscula');
  });

  describe('casos límite', () => {
    it('passwordSegura sin función de usuario ni valor no falla', () => {
      expect(passwordSegura()(new FormControl('Agora2026!'))).toBeNull();
      expect(passwordSegura()(new FormControl(null))).toBeNull();
      expect(passwordSegura(() => null)(new FormControl('Agora2026!'))).toBeNull();
      expect(passwordSegura(() => undefined)(new FormControl('abc'))?.['pwLongitud']).toBe(true);
    });

    it('camposIguales no valida si falta alguno de los campos', () => {
      const grupo = new FormGroup({ password: new FormControl('Agora2026!') });
      expect(camposIguales('password', 'confirmacion')(grupo)).toBeNull();
      expect(camposIguales('otro', 'password')(grupo)).toBeNull();
    });

    it('camposIguales no marca error mientras la confirmación está vacía', () => {
      const grupo = new FormGroup(
        { password: new FormControl('Agora2026!'), confirmacion: new FormControl('') },
        { validators: camposIguales('password', 'confirmacion') },
      );
      expect(grupo.errors).toBeNull();
      expect(grupo.controls.confirmacion.errors).toBeNull();
    });

    it('camposIguales conserva los otros errores de la confirmación', () => {
      const confirmacion = new FormControl('otra');
      const grupo = new FormGroup({ password: new FormControl('Agora2026!'), confirmacion });
      const validar = camposIguales('password', 'confirmacion');

      confirmacion.setErrors({ minlength: { requiredLength: 8 } });
      expect(validar(grupo)).toEqual({ noCoincide: true });
      expect(confirmacion.errors).toEqual({ minlength: { requiredLength: 8 }, noCoincide: true });

      // setValue recalcula los errores propios del control; se vuelven a poner los dos.
      confirmacion.setValue('Agora2026!');
      confirmacion.setErrors({ minlength: { requiredLength: 8 }, noCoincide: true });
      expect(validar(grupo)).toBeNull();
      expect(confirmacion.errors).toEqual({ minlength: { requiredLength: 8 } });
    });

    it('los validadores de formato dejan pasar el campo vacío o null (eso lo revisa required)', () => {
      for (const validador of [correoValido, nombreUsuarioValido, nombrePersonaValido, codigoVerificacion]) {
        expect(validador(new FormControl(''))).toBeNull();
        expect(validador(new FormControl(null))).toBeNull();
      }
      expect(correoValido(new FormControl('   '))).toBeNull();
    });

    it('correoValido y codigoVerificacion ignoran los espacios de los extremos', () => {
      expect(correoValido(new FormControl('  camila@correo.cl  '))).toBeNull();
      expect(codigoVerificacion(new FormControl(' 123456 '))).toBeNull();
    });

    it('nombrePersonaValido ignora los espacios de los extremos', () => {
      expect(nombrePersonaValido(new FormControl('  Ana  '))).toBeNull();
    });

    it('sinSoloEspacios no revisa valores vacíos ni que no son texto', () => {
      expect(sinSoloEspacios(new FormControl(''))).toBeNull();
      expect(sinSoloEspacios(new FormControl(null))).toBeNull();
      expect(sinSoloEspacios(new FormControl(42))).toBeNull();
    });

    it('valorUnico no consulta si el campo está vacío y compara sin espacios', () => {
      const existe = jasmine.createSpy('existe').and.callFake((v: string) => v === 'admin');
      const validador = valorUnico(existe);

      expect(validador(new FormControl('   '))).toBeNull();
      expect(validador(new FormControl(null))).toBeNull();
      expect(existe).not.toHaveBeenCalled();

      expect(validador(new FormControl('  admin '))).toEqual({ yaExiste: true });
      expect(existe).toHaveBeenCalledWith('admin');
    });

    it('mensajeDeError tiene un texto para cada clave conocida', () => {
      expect(mensajeDeError('requiredTrue', true)).toBe('Debes aceptar para continuar.');
      expect(mensajeDeError('maxlength', { requiredLength: 20 })).toBe('No puede superar los 20 caracteres.');
      expect(mensajeDeError('email', true)).toContain('correo válido');
      expect(mensajeDeError('correo', true)).toContain('correo válido');
      expect(mensajeDeError('nombreUsuario', true)).toContain('minúsculas');
      expect(mensajeDeError('nombrePersona', true)).toContain('solo letras');
      expect(mensajeDeError('soloEspacios', true)).toContain('solo espacios');
      expect(mensajeDeError('yaExiste', true)).toBe('Este valor ya está registrado.');
      expect(mensajeDeError('noCoincide', true)).toBe('Las contraseñas no coinciden.');
      expect(mensajeDeError('codigo', true)).toBe('El código tiene 6 dígitos.');
      expect(mensajeDeError('pattern', { requiredPattern: '^a$' })).toBe('El formato no es válido.');
    });

    it('mensajeDeError arma el texto de cada regla de contraseña', () => {
      expect(mensajeDeError('pwLongitud', true)).toBe('La contraseña debe cumplir: entre 8 y 20 caracteres.');
      expect(mensajeDeError('pwSinEspacios', true)).toBe('La contraseña debe cumplir: sin espacios.');
    });

    it('mensajeDeError tiene un texto genérico para claves desconocidas', () => {
      expect(mensajeDeError('otraCosa', null)).toBe('El valor no es válido.');
      expect(mensajeDeError('otraCosa', undefined)).toBe('El valor no es válido.');
    });
  });
});
