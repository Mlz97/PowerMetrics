# Despliegue de PwrMetrics

PwrMetrics corre en **un único VPS con Docker Compose**: Caddy sirve la web y el API en el mismo dominio con HTTPS automático, y el backend, el servicio de análisis y PostgreSQL quedan en la red interna.

> Arquitectura y límites de uso: [ARQUITECTURA.md](ARQUITECTURA.md).

## Qué se levanta

```mermaid
flowchart LR
    U[Navegador] -- HTTPS 443 --> C[caddy<br/>web estática + proxy]
    C -- /api/* --> A[api<br/>Spring, perfil prod]
    A -- POST /analyze --> P[analysis<br/>FastAPI + ffmpeg]
    A --> D[(postgres)]
    A <-- volumen videos<br/>/data/videos --> P
```

| Servicio | Imagen | Expuesto | Datos persistentes |
|---|---|---|---|
| `caddy` | `deploy/Caddy.Dockerfile` (compila `web/` y la sirve) | 80, 443 | `caddy_data` (certificados) |
| `api` | `BEPerfectSquat/Dockerfile` | no | volumen `videos` |
| `analysis` | `PYAnalysisService/Dockerfile` (Python 3.12 + ffmpeg) | no | volumen `videos` |
| `postgres` | `postgres:16-alpine` | no | `pgdata` |

`api` y `analysis` montan el volumen `videos` en la **misma ruta** (`/data/videos`): el API le pasa a Python la ruta del fichero, no el fichero.

## Requisitos del VPS

- Linux con Docker Engine y el plugin Compose.
- 4 GB de RAM y 2 vCPU como mínimo: cada análisis con MediaPipe ocupa un núcleo durante segundos o minutos.
- Un dominio con registro A/AAAA apuntando al VPS y los puertos 80 y 443 abiertos (Caddy los necesita para el certificado).

## Primer despliegue

```bash
git clone <repo> pwrmetrics && cd pwrmetrics
cp deploy/.env.example deploy/.env
# Editar deploy/.env: PWR_DOMAIN y POSTGRES_PASSWORD como mínimo
docker compose -f deploy/docker-compose.yml --env-file deploy/.env up -d --build
```

Comprobar:

| Qué | Cómo | Esperado |
|---|---|---|
| Web | `https://<dominio>` | Pantalla de bienvenida |
| API | `curl -i https://<dominio>/api/session` | `200 []` y una cookie `pwr_cid` con `Secure; HttpOnly` |
| Python no expuesto | `curl http://<ip>:8000` desde fuera | conexión rechazada |
| Límite de subida | subir un fichero de más de 210 MB | `413` |
| Logs | `docker compose -f deploy/docker-compose.yml logs -f api analysis` | sin errores |

## Actualizar

```bash
git pull
docker compose -f deploy/docker-compose.yml --env-file deploy/.env up -d --build
```

El esquema lo crea y lo cambia **Flyway** al arrancar el API, con los scripts de `BEPerfectSquat/src/main/resources/db/migration` (`V1__init.sql`, `V2__...`). Hibernate solo lo valida (`ddl-auto=validate`): si una entidad y la base no coinciden, el API no arranca en lugar de tocar tablas por su cuenta. Todo cambio de entidad necesita un `V<n>__descripcion.sql` nuevo; nunca se edita una migración ya aplicada.

## Copias de seguridad

```bash
docker compose -f deploy/docker-compose.yml exec postgres pg_dump -U pwrmetrics pwrmetrics > pwrmetrics-$(date +%F).sql
```

Los vídeos no se copian: se borran en cuanto termina su análisis (y, si un borrado falla, a los `PWR_RETENTION_DAYS` días).

## Ajustes

Todas las variables están en `deploy/.env.example`. Las que más se tocan:

| Variable | Por defecto | Efecto |
|---|---|---|
| `PWR_RATE_UPLOAD_PER_HOUR` / `_PER_DAY` | 5 / 20 | Subidas por IP antes de responder 429 |
| `PWR_ANALYSIS_CONCURRENCY` | 2 | Análisis a la vez; súbelo con más núcleos |
| `PWR_ANALYSIS_QUEUE_CAPACITY` | 10 | Análisis en espera antes de responder 503 |
| `PWR_ANALYSIS_CPUS` | 2 | CPUs que puede usar el contenedor de análisis |
| `PWR_MAX_VIDEO_SECONDS` | 60 | Vídeos más largos terminan en `ERROR` (la web los rechaza antes de subir si puede leer la duración) |
| `PWR_RETENTION_DAYS` | 7 | Red de seguridad: borra vídeos que no se pudieron borrar al terminar su análisis |
| `PWR_MAX_ANALYSIS_SECONDS` (analysis) | 600 | Límite del análisis fotograma a fotograma; al pasarlo, `ERROR ANALYSIS_TIMEOUT` |
| `PWR_ANALYSIS_READ_TIMEOUT_SECONDS` (api) | 720 | Espera máxima del backend a Python; debe superar `PWR_MAX_ANALYSIS_SECONDS` |

El tamaño máximo de subida (200 MB) está en tres sitios que deben coincidir: `application.properties`, `request_body max_size` del `Caddyfile` y `MAX_UPLOAD_BYTES` en `web/src/api/uploadRules.ts`.
