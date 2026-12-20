# Ágora Foros

Foro en línea con frontend en Angular y tres microservicios en Spring Boot 3.5 que guardan sus datos en Oracle.
Una persona se registra, inicia sesión, busca temas, los lee, publica y comenta. Si algo no cumple las normas del
foro lo reporta, y un moderador o administrador lo banea.

La versión 2.0.0 agregó el tercer microservicio (`ms-moderacion`), el frontend, un arquetipo Maven del que salen
los tres microservicios y el despliegue con Docker en la nube. En la 3.0.0 el frontend dejó las listas en memoria y
usa los tres microservicios, así que lo que se ve y se cambia en la página se lee y se guarda en Oracle. Esa versión
también agregó pruebas unitarias del frontend con Karma y Jasmine, y la cobertura en SonarQube. La 4.0.0 suma las
pruebas unitarias de los tres microservicios, con lo que el frontend y el backend pasan el 80 % de cobertura en
SonarQube, y deja esta versión desplegada en la nube.

## Arquitectura

```mermaid
flowchart LR
    nav[Navegador] -->|HTTPS| caddy
    pm[Postman] -->|HTTPS| caddy
    subgraph vm[VM en la nube con Docker Compose]
        caddy[Caddy<br/>proxy y certificado]
        front[frontend<br/>Angular en nginx]
        usu[ms-usuarios<br/>:8081]
        foro[ms-foro<br/>:8082]
        mod[ms-moderacion<br/>:8083]
        ora[(Oracle Database<br/>FREEPDB1)]
        caddy -->|/| front
        caddy -->|/api/auth, /api/usuarios, /api/roles| usu
        caddy -->|/api/categorias, /api/temas, /api/comentarios| foro
        caddy -->|/api/normas, /api/reportes, /api/sanciones| mod
        mod -->|PUT /baneo con el token del moderador| foro
        usu --> ora
        foro --> ora
        mod --> ora
    end
    acr[(Container Registry)] -.->|docker pull| vm
```

Cada microservicio tiene su propio esquema en Oracle (`USUARIOS_MS`, `FORO_MS` y `MODERACION_MS`) y ninguno lee las
tablas de otro. Por eso `TEMAS.USUARIO_ID` o `REPORTES.CONTENIDO_ID` no tienen llave foránea hacia el otro esquema.

`ms-usuarios` maneja usuarios, roles e inicio de sesión. El login devuelve un token JWT con el id, el nombre de
usuario y el rol. Los otros dos servicios validan ese token con la misma clave y no le preguntan nada a
`ms-usuarios`, así que siguen atendiendo aunque `ms-usuarios` esté caído. El costo es que un token vale hasta que
expira, dos horas después del login, aunque un administrador bloquee la cuenta entre medio.

`ms-foro` maneja categorías, temas y comentarios. Un tema puede estar `ABIERTO`, `CERRADO` o `BANEADO`, y un
comentario puede estar baneado. Lo baneado responde 404 a quien no es moderador y no recibe comentarios.

`ms-moderacion` es el tercer microservicio del caso. Guarda las normas del foro, los reportes de los usuarios y el
historial de sanciones. Cuando un moderador banea o restaura algo, `ms-moderacion` registra la sanción y llama a
`ms-foro` con el mismo token del moderador, así `ms-foro` sigue aplicando sus propios permisos. La sanción se guarda
dentro de una transacción que termina con esa llamada. Si `ms-foro` responde con error, la sanción no queda.

```mermaid
sequenceDiagram
    actor M as Moderador
    participant MOD as ms-moderacion
    participant F as ms-foro
    participant DB as Oracle
    M->>MOD: POST /api/sanciones (BANEAR, TEMA 7, norma N2)
    MOD->>MOD: AccionModeracionFactory elige BanearTemaStrategy
    MOD->>DB: guarda la sanción y resuelve los reportes pendientes
    MOD->>F: PUT /api/temas/7/baneo {"baneado": true} + token
    F->>DB: TEMAS.ESTADO = 'BANEADO'
    F-->>MOD: 200 con el tema
    MOD-->>M: 201 con la sanción y el resultado
```

## Roles

| Rol | Qué puede hacer |
|-----|-----------------|
| `USUARIO` | Publica temas y comentarios, edita o borra lo suyo, reporta contenido ajeno y ve o retira sus reportes. |
| `MODERADOR` | Lo mismo que un USUARIO. Además cierra temas, borra contenido ajeno, revisa reportes, banea y restaura temas y comentarios. |
| `ADMIN` | Lo mismo que un MODERADOR. Además administra usuarios, roles, categorías y normas, y corrige o borra sanciones del historial. |

## Arquetipo

`arquetipo/` es un arquetipo Maven (`cl.agora:agora-microservicio-archetype:1.2.0`). Lo armé con lo que
`ms-usuarios` y `ms-foro` tenían en común. Genera un microservicio que ya trae:

- Spring Boot 3.5 con Java 21 y los paquetes `controller`, `service`, `repository`, `model`, `dto`, `hateoas`,
  `exception` y `security`.
- Seguridad sin estado con el token JWT de `ms-usuarios`, el rol en el claim `rol` y el id del usuario en `uid`. Desde
  la 1.2.0 un token sin `uid` numérico se rechaza con 401.
- Errores en JSON con un `@RestControllerAdvice` y respuestas 401 y 403 con el mismo formato.
- Conexión a Oracle por variables de entorno, local o con el Wallet de Oracle Cloud (`ojdbc11` + `oraclepki`).
- Actuator con health checks, un Dockerfile de dos etapas y un test de la seguridad.
- JaCoCo y la configuración de SonarQube (con `sonar-maven-plugin` desde la 1.2.0).

Para dejarlo disponible en el equipo, cada persona lo instala una vez en su repositorio Maven local. `mvn install`
también corre la prueba del arquetipo, que genera un proyecto de ejemplo y lo compila con sus tests.

```bash
cd arquetipo && mvn install
```

Después se crea un microservicio nuevo así. Con estos parámetros (y la versión 1.0.0) se generó `ms-moderacion`:

```bash
mvn archetype:generate -DarchetypeGroupId=cl.agora -DarchetypeArtifactId=agora-microservicio-archetype \
  -DarchetypeVersion=1.2.0 -DgroupId=cl.agora -DartifactId=ms-moderacion -Dversion=2.0.0 \
  -Dpackage=cl.agora.moderacion -DnombreServicio=Moderacion -Dpuerto=8083 -DesquemaBd=MODERACION_MS
```

`ms-usuarios` y `ms-foro` existían antes del arquetipo. Los dejé con la misma estructura, configuración y Dockerfile
que genera la plantilla.

## Patrones de diseño

En el backend, las acciones de moderación usan **Strategy** y **Factory** (`ms-moderacion/.../strategy`). Banear un
tema, restaurarlo, banear un comentario y restaurarlo son cuatro estrategias que implementan
`AccionModeracionStrategy`. `AccionModeracionFactory` recibe todas las estrategias que Spring encuentra y entrega la
que corresponde al tipo de contenido y a la acción. `SancionService` no tiene un `if` por cada caso, y una acción nueva
es una clase más. `ForoClient` es la única clase que conoce las rutas de `ms-foro` (un Gateway). El resto sigue lo
que trae el arquetipo: capas MVC, Repository con Spring Data, DTOs con validaciones y ensambladores HATEOAS.

En el frontend uso **Repository**, **Facade** y **Observer**. Lo explico en la sección del frontend.

## Frontend

Está en `frontend/`, hecho con Angular 22.3 y Bootstrap 5.3.9 (con bootstrap-icons). Las fuentes Fraunces y Figtree
vienen de npm, así que la página no carga nada de servidores externos. El nombre, el logo (un bocadillo de diálogo con
un pórtico griego), la paleta, la tipografía y las diez ilustraciones son propias. Los colores y las fuentes están
definidos como variables CSS en `src/styles.css`.

Los datos vienen de los tres microservicios por `HttpClient`. La página llama siempre a rutas relativas (`/api/...`)
y lo que está delante de ella reparte cada prefijo a su microservicio, igual que en el diagrama de arriba.

| Dónde corre | Quién reparte `/api` |
|-------------|----------------------|
| `npm start` (puerto 4200) | el proxy de desarrollo de Angular, configurado en `proxy.conf.json` |
| `docker compose` (puerto 8080) | el nginx del contenedor del frontend (`nginx.conf`) |
| la nube | Caddy (`deploy/Caddyfile`) |

Como la página y la API quedan en el mismo origen, el navegador no necesita CORS. El login guarda el token y la cuenta
en `sessionStorage`, así que recargar no cierra la sesión. Un interceptor HTTP agrega `Authorization: Bearer <token>` a
cada llamada, y si un microservicio responde 401 porque el token venció, cierra la sesión. Cuando alguien entra, sale
o se le vence el token, la aplicación vuelve a pedir los datos, porque los microservicios responden distinto según
quién consulta. Lo baneado, por ejemplo, solo le llega a un moderador.

Las páginas usan la grilla de 12 columnas de Bootstrap y las revisé en 375, 768 y 1280 px. En celular y tablet el menú
se pliega, y desde los 1200 px se muestra completo.

| Ruta | Página | Acceso |
|------|--------|--------|
| `/` | Inicio con categorías y temas populares | Público |
| `/explorar` | Búsqueda por texto, categoría, autor y estado | Público |
| `/categorias/:id`, `/temas/:id`, `/normas` | Temas de una categoría, detalle con comentarios, normas del foro | Público |
| `/iniciar-sesion`, `/registro`, `/recuperar-contrasena` | Inicio de sesión, registro y recuperación en tres pasos | Sin sesión |
| `/temas/nuevo`, `/temas/:id/editar`, `/mis-temas` | Publicar y editar temas (solo el autor), lista de temas propios | Con sesión |
| `/perfil`, `/perfil/editar` | Ver y modificar el perfil, cambiar la contraseña, eliminar la cuenta | Con sesión |
| `/mis-reportes` | Reportes enviados, en qué quedaron, y retirar los pendientes | Con sesión |
| `/moderacion` | Reportes pendientes, banear y restaurar temas y comentarios | MODERADOR, ADMIN |
| `/admin/usuarios`, `/admin/categorias`, `/admin/normas`, `/admin/sanciones` | Administración de cuentas, categorías y normas, e historial de sanciones (corregir el motivo o borrar un registro) | ADMIN |

En el detalle de un tema cada persona ve las acciones que le corresponden: comentar si el tema está abierto, editar o
cerrar lo propio, reportar lo ajeno, y banear o eliminar si modera. Los guards `authGuard`, `invitadoGuard` y `rolGuard`
protegen las rutas, y las fachadas vuelven a revisar el permiso antes de ejecutar cada acción.

Recuperar contraseña pide el correo, después el código de seis dígitos y al final la nueva contraseña.
`ms-usuarios` guarda el código en memoria por 10 minutos, acepta 3 intentos por código y, por correo, 5 códigos y
5 fallos por hora. Un correo sin cuenta recibe un código señuelo que nadie conoce, así que pedir y verificar responden
lo mismo exista o no la cuenta, y la recuperación no sirve para averiguar qué correos están registrados. No hay servidor de correo, así que en `docker-compose.yml` la variable `RECUPERACION_MOSTRAR_CODIGO=true`
hace que la respuesta traiga el código y la página lo muestre. Con eso cualquiera que sepa un correo podría cambiar
esa contraseña, así que es solo para una demostración. El compose de `deploy/` la deja en `false`, y se enciende
solo mientras dura una demo, con `RECUPERACION_MOSTRAR_CODIGO=true` en `deploy/.env`. Como no hay pagos en el
caso, no hay ninguna pantalla de pago.

Patrones del frontend:

- Repository. `core/repositories/repositorio-http.ts` es la base. Cada repositorio conoce las rutas de un
  microservicio, traduce el JSON (las listas de Spring HATEOAS vienen en `_embedded`) a los modelos del frontend y
  guarda lo último que llegó en un `signal` privado. Lo reemplaza en cada cambio, nunca lo modifica.
- Facade. `core/facades/` tiene `AuthFacade`, `ForoFacade`, `ModeracionFacade` y `AdminFacade`. Son lo único que
  inyectan los componentes. Revisan lo que la interfaz necesita saber antes de llamar al backend, por ejemplo que nadie
  reporte su propio contenido, y los microservicios lo vuelven a revisar. Cada operación es `async` y devuelve un
  `Resultado` con el mensaje que se muestra al usuario, también cuando el backend responde con error.
- Observer. Los repositorios exponen signals de solo lectura y las fachadas arman vistas con `computed()`, como
  `usuarioActual`, `temasVisibles` o `cantidadPendientes`. Las plantillas observan esas señales y se actualizan solas.
- Las páginas de `features/` son contenedoras y los componentes de `shared/components` solo reciben datos y emiten
  eventos.

Cada formulario es un Reactive Form y repite las reglas en los atributos HTML (`required`, `minlength`,
`maxlength`, `pattern`, `type="email"`), con un mensaje en español bajo cada campo. Los validadores están en
`core/validators/agora.validators.ts`. La contraseña tiene siete reglas y una lista bajo el campo muestra cuáles
faltan: entre 8 y 20 caracteres, una mayúscula, una minúscula, un número, un carácter especial, sin espacios y sin el
nombre de usuario. Si el nombre de usuario, el correo, una categoría o una norma ya existen, el microservicio responde
409 y el formulario muestra su mensaje.

```bash
cd frontend
npm install
npm start                    # http://localhost:4200, con los microservicios corriendo
npm test                     # pruebas unitarias en Chrome (ver Pruebas y cobertura)
npm run build                # dist/agora-web
```

## Estrategia de ramas

Uso GitFlow, la estrategia de la guía con ramas de largo plazo y ramas por tarea:

- `main` tiene solo versiones entregadas, cada una con su tag (`v2.0.0`, `v3.0.0`, `v4.0.0`, `v4.0.1`).
- `develop` junta el trabajo de la versión siguiente.
- `feature/<nombre>` sale de `develop`, tiene una funcionalidad y vuelve a `develop` con un merge.
- `release/<versión>` sale de `develop` cuando la versión está completa. Ahí se ajustan versión y documentación, y
  después se integra a `main` con su tag y de vuelta a `develop`.
- `hotfix/<nombre>` sale de `main` si hay que corregir algo ya entregado.

La guía muestra Trunk Based Development como la mejor opción para microservicios, con un repositorio por servicio y
merges diarios a `main`. Aquí los tres microservicios, el arquetipo y el frontend viven en un solo repositorio, y cada
evaluación es una versión cerrada. Por eso me sirve más GitFlow. `main` queda igual a lo último que entregué mientras
`develop` avanza.

Las ramas de la versión 2.0.0 son `feature/arquetipo`, `feature/foro-baneo`, `feature/servicios-arquetipo`,
`feature/ms-moderacion`, `feature/postman-moderacion`, `feature/docker-cloud`, `feature/frontend-angular`,
`docs/readme-v2`, `fix/revision-v2` (correcciones después de revisar todo contra lo pedido) y `release/2.0.0`.
Las de la versión 3.0.0 son `feature/api-frontend` (lo que le faltaba al backend para el frontend),
`feature/frontend-integracion`, `feature/pruebas-frontend`, `docs/readme-v3`, `fix/revision-v3` y `release/3.0.0`.
Las de la versión 4.0.0 son `feature/pruebas-backend`, `fix/detalles-eft` (texto del pie de página y opciones del
despliegue), `fix/revision-v4` (correcciones que salieron de las pruebas del backend), `fix/sonar-backend` (análisis
de SonarQube en los microservicios), `docs/readme-v4` y `release/4.0.0`. Después, `hotfix/readme-ramas` completó esta
lista en `main` con el tag `v4.0.1`, que solo cambia la documentación.

```bash
git log --oneline --graph --all     # historial con todas las ramas y los merges
git tag                              # v2.0.0, v3.0.0, v4.0.0, v4.0.1
```

## Requisitos

- JDK 21 y Maven 3.9 (cada microservicio trae `./mvnw`)
- Node.js 22 y npm, para el frontend, y Google Chrome para sus pruebas
- Docker con Docker Compose
- Postman

## Cómo levantarlo en un equipo

Todo con Docker. El frontend queda en `http://localhost:8080` y los microservicios en los puertos 8081, 8082 y 8083:

```bash
docker compose up -d --build
```

La primera vez el contenedor de Oracle ejecuta los cuatro scripts de `bd/`, que crean los esquemas, las tablas y los
datos de prueba. `docker compose down` borra los contenedores, y con ellos los datos.

Para trabajar en el código, o para correr todo sin contenedores salvo la base, levanta solo Oracle y corre cada
servicio con Maven en su propia terminal. El frontend queda en `http://localhost:4200` y su proxy manda cada `/api` al
puerto de su microservicio:

```bash
docker compose up -d oracle
cd ms-usuarios && RECUPERACION_MOSTRAR_CODIGO=true ./mvnw spring-boot:run
cd ms-foro && ./mvnw spring-boot:run
cd ms-moderacion && ./mvnw spring-boot:run
cd frontend && npm install && npm start
```

`RECUPERACION_MOSTRAR_CODIGO=true` hace que la página muestre el código de recuperación de contraseña, como en el
compose (ver la sección del frontend).

Las variables `DB_URL`, `DB_USER` y `DB_PASSWORD` cambian la conexión. `JWT_SECRET` tiene que ser la misma en los tres
servicios. Sin ella usan una clave de desarrollo y lo avisan en el log. Con el perfil `cloud` esa clave no sirve y el
servicio no arranca. Para revisar los datos con SQL Developer, conéctate a `localhost:1521`, servicio `FREEPDB1`, con
`USUARIOS_MS` / `AgoraUsr#2026`, `FORO_MS` / `AgoraForo#2026` o `MODERACION_MS` / `AgoraMod#2026`.

## Despliegue en la nube

La versión 4.0.0 corre en https://agora-foros.eastus2.cloudapp.azure.com, una VM de Azure con Docker. Las imágenes
se publican en Azure Container Registry y la VM solo las descarga, no compila nada. `deploy/docker-compose.yml` levanta
Oracle, los tres microservicios, el frontend y Caddy, que saca el certificado HTTPS y reparte las rutas por prefijo
según el diagrama de arriba. Los microservicios corren con el perfil `cloud`, que exige una clave JWT propia. El estado
de cada microservicio se ve en `/salud/usuarios`, `/salud/foro` y `/salud/moderacion`.

Así lo desplegué, en la región `eastus2`:

1. Crear el registry, un token de solo lectura para que la VM descargue las imágenes, y la VM. El puerto 22 queda
   abierto solo para mi IP:

   ```bash
   az group create -n rg-agora-foros -l eastus2
   az acr create -g rg-agora-foros -n agoraforos --sku Basic
   az acr token create -n vm-pull -r agoraforos --scope-map _repositories_pull
   az vm create -g rg-agora-foros -n vm-agora-foros --image Ubuntu2404 --size Standard_B2s \
     --admin-username azureuser --ssh-key-values ~/.ssh/id_ed25519.pub \
     --public-ip-sku Standard --public-ip-address-dns-name agora-foros
   az vm open-port -g rg-agora-foros -n vm-agora-foros --port 80,443 --priority 900
   az network nsg rule update -g rg-agora-foros --nsg-name vm-agora-forosNSG -n default-allow-ssh \
     --source-address-prefixes <mi IP>/32
   ```

2. Publicar las imágenes desde el equipo de desarrollo. El script las construye para `linux/amd64`, aunque el equipo
   sea un Mac con chip ARM:

   ```bash
   az acr login --name agoraforos
   deploy/publicar-imagenes.sh agoraforos.azurecr.io 4.0.0
   ```

3. En la VM, instalar Docker, clonar el repositorio, completar `deploy/.env` a partir de `deploy/.env.example` y
   levantar todo. La B2s tiene 4 GB de RAM y Oracle con los tres microservicios ocupa casi 3, así que le agregué 4 GB
   de swap. `docker login` pide la clave del token `vm-pull`:

   ```bash
   curl -fsSL https://get.docker.com | sudo sh && sudo usermod -aG docker $USER   # y volver a entrar
   sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
   git clone https://github.com/TomasMurua/agora-foros.git && cd agora-foros/deploy
   cp .env.example .env && nano .env
   docker login agoraforos.azurecr.io -u vm-pull
   docker compose pull && docker compose up -d
   ```

4. Para actualizar, se publican imágenes nuevas, se cambia `TAG` en `deploy/.env` y en la VM se corre
   `docker compose pull && docker compose up -d`. La base queda en su volumen, así que los datos no se pierden.

Con `COMPOSE_PROFILES=oracle-local` en `deploy/.env`, la base de datos corre como un contenedor más de la VM, con un
volumen para que los datos sobrevivan a los reinicios. El puerto 1521 no queda expuesto a internet. Para revisarla desde
la VM:

```bash
docker compose exec oracle sqlplus 'MODERACION_MS/"AgoraMod#2026"@//localhost/FREEPDB1'
```

Para usar Oracle Cloud (Autonomous Database):

1. Crear la base y ejecutar los scripts de `bd/` en orden, conectado como ADMIN (por ejemplo desde Database Actions).
   `01_crear_esquemas.sql` crea los usuarios en el tablespace por defecto de la base, que en Autonomous es `DATA`, y
   sus claves cumplen las reglas de Autonomous.
2. Descargar el Wallet de la base y descomprimirlo en `deploy/wallet/`.
3. En `deploy/.env`, borrar `COMPOSE_PROFILES`, `ORACLE_PASSWORD` y la `DB_URL` local, y poner la del Wallet:

   ```
   DB_URL=jdbc:oracle:thin:@<nombre_de_la_base>_high?TNS_ADMIN=/wallet
   ```

Sin el perfil `oracle-local`, el compose no levanta el contenedor de Oracle y los microservicios se conectan con el
Wallet, que queda montado en `/wallet`. Ya traen `oraclepki`, la librería que lo lee.

## Postman

`postman/Agora-Foros.postman_collection.json` tiene 120 solicitudes con 269 pruebas sobre los tres microservicios.
Hay dos entornos: `Agora-Foros-local` apunta a los puertos 8081, 8082 y 8083, y `Agora-Foros-nube` apunta a la URL
pública. Se importan la colección y el entorno, se ejecuta primero la carpeta Autenticación, que guarda los tokens, y
después cualquier otra. La colección completa también corre en el Collection Runner o con newman:

```bash
npx newman run postman/Agora-Foros.postman_collection.json -e postman/Agora-Foros-local.postman_environment.json
```

La carpeta de `ms-moderacion` crea un tema y un comentario, los reporta, los banea, los restaura y al final borra todo
lo que creó, incluidos sus reportes y sanciones. Por eso la colección se puede correr varias veces seguidas y la base
queda con los mismos datos iniciales.

## Pruebas y cobertura

### Frontend

Las pruebas unitarias usan Karma y Jasmine, con el builder `@angular/build:karma` de Angular:

```bash
cd frontend
npm test                   # abre Chrome y vuelve a correr las pruebas al guardar
npm run test:cobertura     # una vez, en Chrome sin ventana, con informe de cobertura
```

Hay 870 pruebas en 60 archivos `*.spec.ts`, cada uno junto a la clase que prueba. Las de repositorios y fachadas usan
`HttpTestingController`, que responde lo mismo que respondería cada microservicio (listas HAL, errores 400, 401, 404
y 409), y revisan qué ruta, método y cuerpo se mandó. Las de componentes cambian las fachadas por dobles con signals y
revisan lo que se ve: el spinner mientras carga, los mensajes de los formularios, los botones deshabilitados mientras
se procesa, los avisos y la navegación. Los datos y las funciones que comparten están en `src/testing/`. Jasmine corre
las pruebas en orden aleatorio, así que ninguna depende de lo que dejó la anterior.

`karma.conf.js` deja el informe de Istanbul en `coverage/agora-web`: `index.html` para verlo en el navegador y
`lcov.info` para SonarQube. Si la cobertura global baja del 80 % en sentencias, ramas, funciones o líneas,
`npm run test:cobertura` termina con error. Hoy da 100 % de sentencias, 99,4 % de ramas, 100 % de funciones y 100 % de
líneas. Quedan fuera del cálculo `main.ts` y los archivos de rutas, que solo declaran configuración.

### SonarQube

`frontend/sonar-project.properties` define el proyecto `agora-foros-frontend`. Analiza `src` sin los `*.spec.ts` ni
`src/testing`, y lee la cobertura desde `coverage/agora-web/lcov.info`. Con SonarQube corriendo en
`http://localhost:9000` y un token generado en *My Account > Security*:

```bash
cd frontend
npm run test:cobertura
SONAR_TOKEN=<token> npm run sonar
```

SonarQube se puede instalar desde el ZIP de sonarsource.com y arrancar con `bin/<sistema>/sonar.sh start`
(`StartSonar.bat` en Windows), o correr en un contenedor con `docker run -d -p 9000:9000 sonarqube:community`.

El último análisis dio 99,8 % de cobertura, 0 bugs, 0 vulnerabilidades, 0 code smells y el quality gate aprobado. Las
contraseñas de las cuentas de demostración que muestra la página de login llevan `NOSONAR`. Son las mismas de la tabla
de usuarios de prueba y las dejé públicas a propósito.

### Backend

Cada microservicio tiene pruebas unitarias con JUnit 5, Mockito y el soporte de pruebas de Spring Security. Son 163 en
`ms-usuarios`, 160 en `ms-foro` y 164 en `ms-moderacion`, y ninguna necesita Oracle ni red:

- Los servicios se prueban con los repositorios simulados con Mockito: reglas de negocio, permisos por rol, conflictos y
  datos que no existen.
- Los controladores se prueban con `@WebMvcTest` y la configuración de seguridad real. Las pruebas mandan tokens con el
  rol de cada caso y revisan el JSON de la respuesta, los enlaces HATEOAS y los errores 400, 401, 403, 404 y 409.
- Otras pruebas firman tokens HS256 de verdad y los pasan por el decodificador del servicio: vencidos, firmados con otra
  clave, sin `uid` o mal formados.
- En `ms-moderacion`, el cliente de `ms-foro` se prueba con `MockRestServiceServer`, incluidos los casos en que
  `ms-foro` responde con error o no contesta, y las cuatro estrategias de moderación con su fábrica.

JaCoCo mide la cobertura al correr las pruebas y deja `target/site/jacoco/jacoco.xml`, que es lo que lee SonarQube.
Cada `pom.xml` trae la clave de su proyecto (`agora-foros-ms-usuarios`, `agora-foros-ms-foro` y
`agora-foros-ms-moderacion`). Queda fuera solo la clase `*Application`, que únicamente arranca Spring.

```bash
cd ms-usuarios
./mvnw verify                                  # pruebas e informe en target/site/jacoco/index.html
./mvnw sonar:sonar -Dsonar.token=<token>       # después de verify, sube el análisis a SonarQube
```

El último análisis en SonarQube dio 99,8 % de cobertura en `ms-usuarios` y 100 % en `ms-foro` y `ms-moderacion`, los
tres con 0 bugs, 0 vulnerabilidades, 0 code smells y el quality gate aprobado. La configuración de seguridad desactiva
CSRF y lleva `NOSONAR` con la razón al lado: la API no usa sesión ni cookies, y el token viaja en el header
`Authorization`, que el navegador no agrega solo en una solicitud que arma otro sitio.

Hoy JaCoCo da 100 % de líneas en los tres. En ramas, `ms-foro` y `ms-moderacion` llegan a 100 % y `ms-usuarios` a
99,5 %. La rama que falta es un código de recuperación correcto para un correo sin cuenta, que solo se alcanza
adivinando un número al azar.

## Usuarios de prueba

| Usuario | Correo | Contraseña | Rol |
|---------|--------|------------|-----|
| admin | admin@agoraforos.cl | Admin2026! | ADMIN |
| moderador | moderador@agoraforos.cl | Moder2026! | MODERADOR |
| camila.diaz | camila.diaz@correo.cl | Usuario2026! | USUARIO |
| matias.soto | matias.soto@correo.cl | Usuario2026! | USUARIO |
| fernanda.lagos | fernanda.lagos@correo.cl | Usuario2026! | USUARIO |

## Endpoints

Donde la columna Acceso dice "Con sesión" o nombra un rol, hay que mandar el header `Authorization: Bearer <token>`
con el token del login. En la nube todas las rutas cuelgan del mismo dominio.

### ms-usuarios, `http://localhost:8081`

| Método | Ruta | Qué hace | Acceso |
|--------|------|----------|--------|
| POST | `/api/auth/login` | Inicia sesión con nombre de usuario o correo y devuelve el token | Público |
| POST | `/api/auth/recuperacion` | Genera un código de recuperación para el correo | Público |
| POST | `/api/auth/recuperacion/verificar` | Revisa el código antes de pedir la nueva contraseña | Público |
| POST | `/api/auth/recuperacion/restablecer` | Cambia la contraseña con el código | Público |
| POST | `/api/usuarios` | Registra un usuario. Un ADMIN con sesión puede indicar `rolId` | Público |
| GET | `/api/usuarios?rol=` | Lista usuarios. El filtro por rol es opcional | ADMIN, MODERADOR |
| GET | `/api/usuarios/me` | Devuelve la cuenta que inició sesión | Con sesión |
| GET | `/api/usuarios/{id}` | Devuelve un usuario | La propia cuenta, ADMIN, MODERADOR |
| PUT | `/api/usuarios/{id}` | Modifica datos. Solo un ADMIN cambia `rolId` y `activo` | La propia cuenta, ADMIN |
| DELETE | `/api/usuarios/{id}` | Elimina la cuenta | La propia cuenta, ADMIN |
| GET | `/api/roles`, `/api/roles/{id}` | Lista los roles o devuelve uno | Público |
| POST, PUT, DELETE | `/api/roles`, `/api/roles/{id}` | Crea, modifica o elimina roles | ADMIN |

### ms-foro, `http://localhost:8082`

| Método | Ruta | Qué hace | Acceso |
|--------|------|----------|--------|
| GET | `/api/categorias`, `/api/categorias/{id}` | Lista las categorías o devuelve una | Público |
| GET | `/api/categorias/{id}/temas` | Lista los temas de una categoría | Público |
| POST, PUT, DELETE | `/api/categorias`, `/api/categorias/{id}` | Crea, modifica o elimina categorías | ADMIN |
| GET | `/api/temas?q=&categoriaId=&autor=&estado=` | Busca temas. Todos los filtros son opcionales | Público |
| GET | `/api/temas/populares?limite=5` | Lista los temas más vistos | Público |
| GET | `/api/temas/{id}` | Devuelve un tema y le suma una visita | Público |
| POST | `/api/temas` | Publica un tema | Con sesión |
| PUT | `/api/temas/{id}` | El autor cambia título, contenido o categoría. Autor, MODERADOR o ADMIN lo abren o cierran | Con sesión |
| PUT | `/api/temas/{id}/baneo` | Banea (`true`) o restaura (`false`) el tema. Lo usa `ms-moderacion` | MODERADOR, ADMIN |
| DELETE | `/api/temas/{id}` | Elimina el tema junto con sus comentarios | Autor, MODERADOR, ADMIN |
| GET | `/api/temas/{id}/comentarios` | Lista los comentarios de un tema | Público |
| POST | `/api/temas/{id}/comentarios` | Comenta un tema abierto | Con sesión |
| GET | `/api/comentarios?usuarioId=&baneado=` | Lista comentarios de todos los temas, por autor o por baneo | Público |
| GET | `/api/comentarios/{id}` | Devuelve un comentario | Público |
| PUT | `/api/comentarios/{id}` | Edita el comentario | Autor |
| PUT | `/api/comentarios/{id}/baneo` | Banea o restaura el comentario. Lo usa `ms-moderacion` | MODERADOR, ADMIN |
| DELETE | `/api/comentarios/{id}` | Elimina el comentario | Autor, MODERADOR, ADMIN |

Lo baneado solo aparece en las consultas de un MODERADOR o ADMIN. Para los demás responde 404.

### ms-moderacion, `http://localhost:8083`

| Método | Ruta | Qué hace | Acceso |
|--------|------|----------|--------|
| GET | `/api/normas?soloActivas=`, `/api/normas/{id}` | Lista las normas del foro o devuelve una | Público |
| POST, PUT | `/api/normas`, `/api/normas/{id}` | Crea o modifica una norma. Con `activa: false` se desactiva | ADMIN |
| DELETE | `/api/normas/{id}` | Elimina una norma que no aparece en reportes ni sanciones | ADMIN |
| POST | `/api/reportes` | Reporta un tema o comentario e indica la norma. Revisa en `ms-foro` que exista | Con sesión |
| GET | `/api/reportes/mios` | Reportes de quien inició sesión | Con sesión |
| GET | `/api/reportes?estado=&tipo=&contenidoId=` | Bandeja de reportes | MODERADOR, ADMIN |
| GET | `/api/reportes/{id}` | Devuelve un reporte | Autor, MODERADOR, ADMIN |
| PUT | `/api/reportes/{id}` | Cierra el reporte como `RESUELTO` o `DESCARTADO` | MODERADOR, ADMIN |
| DELETE | `/api/reportes/{id}` | Elimina un reporte. El autor puede retirar el suyo mientras está pendiente | Autor, ADMIN |
| POST | `/api/sanciones` | Banea o restaura un tema o comentario en `ms-foro` y registra la sanción. Al banear resuelve los reportes pendientes de ese contenido | MODERADOR, ADMIN |
| GET | `/api/sanciones?tipo=&contenidoId=&accion=` | Historial de sanciones | MODERADOR, ADMIN |
| GET | `/api/sanciones/{id}` | Devuelve una sanción | MODERADOR, ADMIN |
| PUT | `/api/sanciones/{id}` | Corrige el motivo o la norma. No vuelve a ejecutar la acción | ADMIN |
| DELETE | `/api/sanciones/{id}` | Borra la sanción del historial. No deshace el baneo | ADMIN |

Ejemplo de baneo:

```json
POST /api/sanciones
{
  "tipoContenido": "TEMA",
  "contenidoId": 2,
  "accion": "BANEAR",
  "normaId": 2,
  "motivo": "Publicidad de un servidor pagado",
  "reporteId": 1
}
```

### Errores

Todos los errores vuelven en JSON con esta forma:

```json
{
  "timestamp": "2026-11-21T22:36:16.872554",
  "status": 400,
  "error": "Bad Request",
  "mensaje": "La solicitud tiene datos inválidos",
  "ruta": "/api/reportes",
  "detalles": { "motivo": "El motivo debe tener entre 10 y 300 caracteres" }
}
```

| Código | Cuándo aparece |
|--------|----------------|
| 400 | Faltan datos o vienen con un formato inválido, se intenta banear sin indicar la norma o reportar contenido propio |
| 401 | No hay token, el token no sirve o la contraseña no coincide |
| 403 | El rol no tiene permiso o la cuenta está bloqueada |
| 404 | El recurso no existe, o está baneado y quien consulta no modera |
| 409 | Datos repetidos, comentario en un tema cerrado o baneado, reporte ya revisado o contenido que ya estaba baneado |
| 429 | Demasiados códigos o intentos de recuperación de contraseña para el mismo correo en una hora |
| 503 | `ms-moderacion` no pudo contactar a `ms-foro` |

## Estructura del repositorio

```
agora-foros/
├── arquetipo/          arquetipo Maven de los microservicios
├── bd/                 scripts de Oracle: esquemas, tablas y datos de los tres servicios
├── deploy/             despliegue en la nube: compose, Caddyfile y script para publicar imágenes
├── docker/initdb/      carga los scripts al crear el contenedor de Oracle
├── docker-compose.yml  todo el sistema en un equipo
├── frontend/           aplicación Angular
├── ms-usuarios/        usuarios, roles e inicio de sesión
├── ms-foro/            categorías, temas y comentarios
├── ms-moderacion/      normas, reportes y sanciones
└── postman/            colección y entornos de Postman
```

## Autor

Tomas Murua Peixoto
