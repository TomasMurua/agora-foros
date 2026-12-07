// Configuración de Karma para las pruebas unitarias del frontend.
// `npm test` abre Chrome y vuelve a correr las pruebas al guardar un archivo.
// `npm run test:cobertura` corre una vez en Chrome sin ventana y deja el informe de
// cobertura (Istanbul) en coverage/agora-web: index.html para el navegador y
// lcov.info para SonarQube.
const path = require('path');

module.exports = function (config) {
  config.set({
    basePath: '',
    frameworks: ['jasmine'],
    plugins: [
      require('karma-jasmine'),
      require('karma-chrome-launcher'),
      require('karma-jasmine-html-reporter'),
      require('karma-coverage'),
    ],
    client: {
      jasmine: {
        // Orden aleatorio: una prueba no puede depender de lo que dejó la anterior.
        random: true,
      },
      clearContext: false,
    },
    jasmineHtmlReporter: {
      suppressAll: true,
    },
    coverageReporter: {
      // COBERTURA_DIR permite correr un subconjunto de pruebas sin pisar el informe completo
      // (en ese caso no se aplica el umbral global).
      dir: process.env.COBERTURA_DIR || path.join(__dirname, 'coverage/agora-web'),
      subdir: '.',
      reporters: [{ type: 'html' }, { type: 'lcovonly', file: 'lcov.info' }, { type: 'text-summary' }],
      // Si la cobertura global baja del 80 %, `npm run test:cobertura` termina con error.
      check: process.env.COBERTURA_DIR
        ? undefined
        : { global: { statements: 80, branches: 80, functions: 80, lines: 80 } },
    },
    reporters: ['progress', 'kjhtml'],
    browsers: ['Chrome'],
    customLaunchers: {
      ChromeHeadlessSinSandbox: {
        base: 'ChromeHeadless',
        flags: ['--no-sandbox', '--disable-gpu'],
      },
    },
    restartOnFileChange: true,
  });
};
