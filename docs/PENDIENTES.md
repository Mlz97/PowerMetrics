# Pendientes

Lista viva de lo que queda por resolver, ordenada por prioridad. Al cerrar un punto, márcalo y anota el commit o PR que lo resolvió.

> Contexto técnico de cada pieza: [ARQUITECTURA.md](ARQUITECTURA.md).

## Prioridad alta: bloquea o pone en riesgo el trabajo

- [x] **Publicar el historial sin vídeos.** `origin/main` reescrito sin `BEPerfectSquat/uploads/` (force push a `c13171d`); `backup/before-video-purge` borrada y `git gc --prune=now` ejecutado (`.git` de 46 MB a 1,2 MB).
- [ ] **Integrar `feat/depth-rule-async-analysis` en `main`** (PR o merge).
- [x] **Compilar la app** tras integrar `fix/pending-items`: `./gradlew assembleDebug testDebugUnitTest` en verde, incluido `SessionStatsTest` (3/3).
- [ ] **Prueba de punta a punta** con MediaPipe instalado: subir un vídeo real y comprobar que la sesión termina en `FINISHED` y la regla de profundidad da resultados razonables.
- [x] **Versión de Python del servicio.** `mediapipe==0.10.14` solo publica wheels para cp39–cp312, así que no se instala en 3.14. El servicio usa Python 3.12 (`PYAnalysisService/.python-version`); MediaPipe 1.x sí tiene wheel universal, pero no se ha comprobado que mantenga la API `mp.solutions` que usan los analizadores. (4db2fc8)
- [x] **Tests del backend en JDK 25.** `byte-buddy.version` fijado a 1.17.6 en el `pom.xml` (la 1.15.11 que trae Spring Boot 3.4 rechaza JDK 25); `./mvnw test` pasa sin flags. Sustituye al flag experimental en el `argLine` de `fix/pending-items`. (118b5f2)
- [x] **Integrar `fix/pending-items`** en `feat/vertical-jump` (merge).
- [ ] **Tráfico HTTP en claro en la app.** Con `targetSdk 36` Android bloquea `http://` por defecto y el manifiesto no declara `usesCleartextTraffic` ni `networkSecurityConfig`. La app compila, pero no se ha probado en un dispositivo. Si falla, permitir solo `10.0.2.2` en un `network_security_config.xml` de debug.

## Lanzamiento web (`feat/pwrmetrics-web`)

Seguimiento: `odd/tasks/pwrmetrics-web-launch.md`.

- [ ] **Primer despliegue real** en el VPS con `deploy/docker-compose.yml`: en la máquina de desarrollo no hay Docker, así que ni las imágenes ni el Compose se han construido nunca.
- [ ] **Prueba con un `.mov` HEVC real de iPhone** en el stack de Docker: la normalización se ha probado con un HEVC sintético rotado y un ffmpeg 7.1 local; `ffprobe` no se ha ejecutado nunca (solo su parseo, con tests).
- [ ] **Revisar la web en un navegador real** (Chrome, Safari en iPhone): compila, los tests pasan y el API responde a través del proxy de Vite, pero no se ha mirado ninguna pantalla.
- [ ] **numpy en la imagen de análisis**: el venv local funciona con numpy 2.5.4 y `mediapipe==0.10.14`; si `pip install` en Docker resuelve otra versión incompatible, fijar `numpy` en `requirements.txt`.
- [ ] **Mensaje de error del análisis**: un vídeo rechazado por Python (demasiado largo, sin pista de vídeo) deja la sesión en `ERROR` sin decir por qué; la web muestra un mensaje genérico. Guardar el motivo en la sesión.
- [ ] **App Android y la cookie de propietario**: OkHttp no guarda cookies por defecto, así que cada petición recibe un `pwr_cid` nuevo y la app no ve su historial. Añadir un `CookieJar` persistente.
- [ ] **Política de privacidad**: rellenar Facilita RGPD con el inventario de [PRIVACIDAD.md](PRIVACIDAD.md) y publicarla en el enlace "Privacidad" del pie; allí están los datos que faltan (responsable, VPS, edad mínima, conservación de métricas, "Borrar mi historial").
- [ ] **Acelerar más el análisis cambia las velocidades** (`odd/tasks/faster-analysis.md`, T2b): analizar 1 de cada 2 fotogramas baja de ~190 s a ~100 s y el modelo de pose ligero (`model_complexity=1`) a ~76 s, pero las velocidades cambian entre un 4 % y un 28 %. Decidir con más vídeos y, a ser posible, una medida de referencia (encoder o app VBT).
- [ ] **El límite del backend no es un tiempo total**: el read timeout de RestTemplate es por lectura del socket; si la VM de Docker Desktop se congela (prueba local del 1-dic: VM con 9+ min menos de uptime, análisis de 21 min sin que saltara ningún límite) ninguno de los dos relojes avanza. En un VPS es menos probable; un tope total en el backend (`Future.get` con timeout) lo cerraría.
- [ ] **Velocidad de la primera rep sensible al entorno**: el vídeo a 45º da 0,51 m/s en local (ffmpeg 9.0) y 0,32 en Docker (ffmpeg 7.1); la segunda coincide (0,70/0,71). La escala usa la mediana de las piernas vistas hasta ese momento, y la primera rep tiene pocas muestras. Calcular la escala con todas las muestras al final.
- [ ] **Avisos de matplotlib/fontconfig en el contenedor**: el usuario `pwr` no tiene `$HOME`; crear el usuario con home o fijar `MPLCONFIGDIR=/tmp/matplotlib`.
- [ ] **Sesiones sin propietario**: las creadas antes del cambio tienen `owner_id` nulo y nadie las ve. En local da igual (H2 en memoria); si alguna base de datos ya tenía datos, asignarlas o borrarlas.
- [ ] **IP real detrás de Caddy**: el límite por IP confía en que Caddy sobrescriba el `X-Forwarded-For` del cliente y en que Tomcat trate la red de Docker (172.16/12) como proxy interno. Son los valores por defecto de ambos, pero nada del repositorio los fija.
- [ ] **IPv6 y límite por IP**: los buckets van por dirección completa; quien controle un /64 puede rotar direcciones. Agrupar IPv6 por prefijo si aparece abuso.
- [x] **Detalle de errores de Python**: el 500 del servicio de análisis devuelve solo `Analysis failed`; el stderr de ffmpeg queda en el log. (ecbb6ce)
- [ ] **Las subidas rechazadas (400, 413) cuentan para el límite por IP** (las 503 de cola llena ya no): es deliberado (también gastan ancho de banda), pero un usuario que se equivoca de fichero tres veces se queda sin subidas durante una hora con el límite por defecto de 5/hora.

## Landing (`odd/tasks/landing-integration.md`)

- [ ] **Revisar la landing en un navegador** contra la original (`powermetrics-web/`): se portó de Tailwind a CSS a mano y solo se ha comprobado que compila.
- [ ] **Google Fonts**: la web carga Archivo y JetBrains Mono desde Google, que recibe la IP de cada visitante (dato personal en la UE). Alojar las fuentes en el propio servidor antes de publicar.
- [x] **Datos de ejemplo**: el ranking inventado se sustituye por un aviso de "se actualizará cuando haya suficientes datos"; se quitan "< 30 s por vídeo" y "en segundos" (un vídeo real tarda minutos) y las menciones a publicar en el ranking. Las gráficas del hero y de Métricas siguen siendo una serie de ejemplo que ilustra el resultado.
- [ ] **Foto del hero** (`web/public/images/hero-squat.*`, generada con IA y señalada así en la web): ya sin logos comerciales, pero la camiseta dice "TEAM SPAIN" con la bandera, lo que puede sugerir la selección española; mejor una versión sin ello antes del lanzamiento público. Es de 496×332: en pantallas retina se ve algo blanda; con una de ~1000 px de ancho bastaría.
- [ ] **Enlaces del pie**: privacidad, términos y contacto apuntan a `#faq` y el de GitHub a `https://github.com`.
- [ ] **Marca**: la landing dice "POWERMETRICS" y la app "PwrMetrics". Unificar.
- [ ] **`/analizar` sin probar con un vídeo real**: compila y la lógica tiene tests, pero no se ha subido ningún vídeo desde esa pantalla.
- [ ] **Métricas de `/analizar` que no existen en el API**: la potencia de la sentadilla (la pantalla original la calculaba con la carga) no se muestra, y la velocidad sale en "1/s" (ver *Velocidad real*); los ejemplos de la landing siguen hablando de m/s. Las fases "En cola" y "Calculando métricas" tampoco existen: se muestra el % de subida y después una barra indeterminada.
- [ ] **Salto en `/analizar` sin peso corporal**: la pantalla no lo pide, así que el API no calcula la potencia del salto.
- [ ] **Errores en `/analizar`**: cualquier fallo muestra el mensaje genérico; los motivos concretos del API (429, 503, 413) están en inglés en `errors.ts` y no se enseñan.
- [ ] **Acceso a `/app`**: ningún botón de la landing lleva ya a la app (historial, comunidad, perfil); solo se llega escribiendo la URL.

## Avisos de la revisión por partes de `feat/pwrmetrics-web`

Avisos no bloqueantes que siguen vigentes tras `fix/review-advisories` (`odd/tasks/review-advisories.md`). Detalle por parte en `PowerMetrics-worktrees/review-notes/`, fuera del repositorio.

- [ ] **Dependencias que solo se arreglan con versión mayor**: vitest 2 → 5 (tinypool, `@vitest/mocker`), vite 5 → 8 (esbuild y path traversal del servidor de desarrollo) y react-router-dom 6 → 7 (redirección externa, moderada). Afectan al entorno de desarrollo salvo la de react-router.
- [ ] **Reembolso ilimitado en 503**: mientras la cola está llena, una IP puede encadenar subidas de 200 MB porque cada 503 devuelve su token (`RateLimitFilter`). Limitar los reembolsos por ventana.
- [x] **Lado largo sin tope** en la normalización: ahora se limita a 1920 px (y el corto a 1080), sin ampliar nunca. Expresión probada con tests, no con un ffmpeg real. (ecbb6ce)
- [x] **Rutas temporales fijas** (`_normalized.mp4`, `.raw.mp4`): llevan un sufijo aleatorio por análisis. (ecbb6ce)
- [x] **`OSError` al recodificar el anotado**: se captura igual que `RuntimeError` y se conserva el mp4v. (ecbb6ce)
- [ ] **`-fps_mode` necesita ffmpeg ≥ 5.1**: Docker trae 5.1; falla en máquinas locales con ffmpeg antiguo.
- [ ] **Retención con borrado parcial**: si se borra el anotado y falla el original, la base de datos sigue apuntando al anotado ya borrado (`VideoRetentionJob`).
- [ ] **Doble fallo al deshacer una subida rechazada**: si falla el borrado de la fila (`deleteRowById`) tras borrar el fichero, o falla el `save` de la fila huérfana, la fila queda ligada a la sesión y el reintento choca con la clave única de `VIDEO(SESSION_ID)` (500). Requiere dos fallos seguidos de base de datos.
- [ ] **`VideoServiceRollbackTest` purga todos los vídeos** del contexto H2 compartido con una retención negativa; acotar la purga a sus propias filas.
- [ ] **Apagado del servidor**: el pool de análisis no espera a sus tareas y nada recupera las sesiones que quedan en `PROCESSING` tras un despliegue.
- [ ] **Un 429 al consultar el estado del análisis** se trata como fallo definitivo, no como transitorio (`web/src/hooks/analysisRun.ts`).
- [ ] **429 sin cabeceras CORS**: solo afecta si `VITE_API_BASE` apunta a otro origen.
- [ ] **Clientes detrás de CGNAT** comparten bucket por IP.
- [ ] **Perfil**: los valores guardados no se acotan a los límites de los selectores (un peso corporal de 0 es posible); "83 kg class" está fijo en Inicio; `navigate(-1)` en Perfil no tiene ruta de respaldo; el redondeo del tamaño puede decir "200 MB; el límite es 200 MB".
- [ ] **Huecos de tests**: páginas, almacenamiento del perfil, recodificación del anotado y `PWR_REQUIRE_FFMPEG` en Python, el 413 real de multipart (hoy lo lanza un mock), el test de retención que se traga la excepción, y vitest no incluye `*.test.tsx`.
- [ ] **Legibilidad**: unas 20 sugerencias menores (constantes repetidas como el ancho de 480 px, nombres engañosos, comentarios obsoletos) listadas en las notas de la revisión.

## Prioridad media: funcionalidad y calidad de las métricas

- [x] **Migraciones con Flyway.** `V1__init.sql` con el esquema actual; Hibernate pasa a `ddl-auto=validate`. Perfil `local` contra PostgreSQL en la máquina de desarrollo.
- [x] **Persistencia real.** Perfil `prod` con PostgreSQL (Docker Compose); en local sigue H2 en memoria. Los vídeos se borran a los 7 días (`VideoRetentionJob`). (561b7f0, 0ccd1c9)
- [x] **Sin vídeo anotado y límite de tiempo completo** (`odd/tasks/faster-analysis.md`): Python ya no dibuja ni recodifica el anotado (−7 % de tiempo, resultado idéntico) y `PWR_MAX_ANALYSIS_SECONDS` cubre también ffprobe/ffmpeg. Limitar hilos se midió y no acelera (MediaPipe usa un solo núcleo).
- [x] **Robustez para la beta** (`odd/tasks/beta-robustness.md`): motivo del error por código, límite de tiempo del análisis, reintento ante 429, apagado ordenado y recuperación al arrancar, y borrado de los vídeos en cuanto termina el análisis.
- [x] **Histórico y Estadísticas.** `GET /session` lista las sesiones (la más reciente primero) y las dos pantallas lo usan; las estadísticas solo cuentan sesiones `FINISHED`. (884d3cf)
- [ ] **Velocidad real.** `concentricVelocity` es `1 / tiempo de subida` (1/s), no m/s. Para tener m/s hace falta una escala (altura del usuario, diámetro del disco...).
- [ ] **Calibrar la regla de profundidad** con vídeos reales: usa centros articulares de MediaPipe y no la cresta de la cadera ni la parte superior de la rodilla.
- [x] **Errores silenciados en Python.** El bucle de frames registra el primer fallo con traza y un resumen al final (`services/frame_errors.py`); `error_log.txt` se sustituye por `logger.exception`. (4db2fc8)
- [x] **Mensajes de error del backend.** Estado de sesión inválido → 409 `INVALID_STATE` con el estado actual; `IllegalArgumentException` devuelve su propio mensaje; `StorageException` → 500 `STORAGE_ERROR`; vídeo vacío → 400. (3c8ef1a)
- [ ] **Acoplamiento por disco.** Python recibe una ruta absoluta del backend. En Docker Compose comparten el volumen `videos` en la misma ruta, así que funciona en un VPS; para separar los servicios en varias máquinas haría falta enviar el fichero o usar un almacenamiento común (S3).

## Prioridad baja: limpieza

- [x] `weightKg.intValue()` trunca el peso (102,5 kg → 102): ahora se guarda y se devuelve como decimal. (77f359b)
- [x] `AnalysisSessionService` usa nombres de clase completos en vez de imports. (3c8ef1a)
- [x] `prepareVideoPart` carga el vídeo entero en memoria: ahora usa `ContentUriRequestBody` en streaming. (2406fa3)
- [x] `BASE_URL` fija a `10.0.2.2`: ahora es `BuildConfig.BASE_URL` por build type, sobrescribible con `-PdebugBaseUrl=` / `-PreleaseBaseUrl=`. (2406fa3)
- [x] Dos endpoints de subida: se elimina `POST /video`; queda `POST /session/{id}/video`. (77f359b)
- [x] `readTimeout` de 120 s en la app: baja a 30 s, las respuestas ya son inmediatas con el polling. (2406fa3)
- [x] `opencv-python` sin versión fijada: `opencv-python==4.10.0.84`. (4db2fc8)
- [x] `pydantic==2.6.1` sin wheel para Python 3.14: `pydantic==2.14.1`, que tiene wheels para 3.12 y 3.14 y funciona con `fastapi==0.109.2`. (4db2fc8)
- [x] La respuesta de sesión expone `reps[]` de la sentadilla y la app la muestra. (77f359b)
- [x] La app mostraba la velocidad concéntrica en "m/s": ahora "1/s". (2406fa3)
- [x] Carpetas `.idea/` versionadas: fuera del repositorio e ignoradas. (c4c4df2)
- [ ] `numpy` no está fijado y `mediapipe==0.10.14` es anterior a NumPy 2: si al instalar aparece "compiled using NumPy 1.x", fijar `numpy<2`.

## Salto vertical

Implementado en `feat/vertical-jump` (seguimiento: `odd/tasks/vertical-jump.md`). Queda:

- [x] **Compilar la app** con los cambios del salto (selector, campos, aviso de FPS, resultado): compila sin errores.
- [ ] **Calibrar con vídeos reales**: umbral de vuelo (5 % de la pierna), duración mínima (0,1 s) y ventana del contramovimiento (1,5 s).
- [ ] **Grabar desde la app a 60 fps**: hoy solo se elige un vídeo de la galería y se avisa si viene por debajo de 60 fps.
- [ ] **Salto en curso al final del vídeo**: si el vídeo termina en el aire, ese salto no se cuenta.
- [ ] Solo existe el CMJ; el salto sin contramovimiento (SJ) o el drop jump necesitarían su propio tipo.
