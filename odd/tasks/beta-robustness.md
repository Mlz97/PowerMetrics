# Beta robustness: R1-R4 and delete videos after analysis

Make the analysis pipeline survive restarts, explain why an analysis failed, bound its duration, retry polling on 429, and delete videos as soon as the analysis ends. Prepare the data inventory for the AEPD "Facilita RGPD" tool.
Branch: `feat/beta-robustness` (from main dbf0a52) · Runners: `./mvnw test` (BEPerfectSquat), `.venv/Scripts/python -m unittest discover -s tests` (PYAnalysisService), `npm test` + `npx tsc -b` (web). Engram mirror: unavailable (no memory tools in this session).

## Specs

- S1 (R1) "Si el API se reinicia (cualquier despliegue), las sesiones en análisis se quedan en `PROCESSING` para siempre" -> "Apagado ordenado: dejar terminar los análisis en curso unos segundos. Y al arrancar, reencolar las sesiones colgadas que tengan el vídeo, o marcarlas como `ERROR`".
- S2 (R2) "Un vídeo rechazado solo muestra "no se pudo analizar"" -> "Guardar el motivo (vídeo demasiado largo, sin pista de vídeo, no se detecta a la persona…) en una columna nueva, con la primera migración real `V2`, y mostrarlo en la web en ES/EN".
- S3 (R3) "Un análisis que tarda mucho no tiene límite claro, y con casi 6 minutos por vídeo eso importa" -> "Límite de tiempo por análisis; al pasarse, `ERROR` con su motivo. La web lo dice en vez de quedarse esperando".
- S4 (R4) "Un 429 al consultar el estado se trata como fallo definitivo" -> "Tratarlo como fallo pasajero y reintentar respetando `Retry-After`".
- S5 Option A: "(a) justo después de analizar, y el usuario solo ve las métricas" — the original and the annotated video are deleted as soon as the analysis ends (FINISHED or ERROR); the result screens show metrics only; texts stop promising the analyzed video or a 7-day retention.
- S6 "respecto a la proteccion de datos vamos con lo de facilita rgpd" — the user fills in the AEPD Facilita RGPD tool; the repo provides the inventory of what is processed (data, purpose, retention, processors) to answer it.

## Contract (shared by T1, T2-T4, T5)

- Python `POST /analyze` rejection: HTTP 422 with body `{"detail": {"code": "<CODE>", "message": "<human text>"}}`. Codes: `VIDEO_TOO_LONG`, `NO_VIDEO_TRACK`, `VIDEO_UNREADABLE` (OpenCV/ffmpeg cannot read or convert it), `NO_PERSON_DETECTED` (no frame has a detected pose), `ANALYSIS_TIMEOUT` (frame loop passed `PWR_MAX_ANALYSIS_SECONDS`, default 600). Any other failure stays 500 `{"detail": "Analysis failed"}`. On any failure Python removes the partial `_analyzed.mp4` it wrote.
- Backend session JSON gains `errorCode: string | null`: null unless `state` is `ERROR`; then one of the Python codes above, `ANALYSIS_TIMEOUT` also when the backend read timeout fires, `ANALYSIS_INTERRUPTED` when a restart found the session in PROCESSING and it could not be requeued, or `ANALYSIS_FAILED` for anything else (500, connection error, unknown code). Stored in `analysis_session.error_code varchar(40)` (Flyway `V2__session_error_code.sql`).
- After FINISHED or ERROR the backend deletes the original and the annotated file and nulls both paths: `GET /video/download/{sessionId}` answers 404 from then on. The web never requests it.

## Tasks

- T1 [S2, S3] Python: stable error codes in the 422 body (VIDEO_TOO_LONG, NO_VIDEO_TRACK, VIDEO_UNREADABLE, NO_PERSON_DETECTED, ANALYSIS_TIMEOUT), deadline checked in the frame loops, partial annotated output removed on failure + tests — gentle-ai-worker — done (ea65333), RED 10 failures/7 errors -> GREEN 106 OK (2 ffmpeg skips)
- T2 [S2, S3] Backend: V2 `error_code`, AnalysisClient reads the code (ANALYSIS_FAILED otherwise), `errorCode` in the session response, read timeout above the Python limit + tests — inline — commit: pending
- T3 [S5] Backend: delete original and annotated files when the session ends (FINISHED or ERROR), null the paths; retention job stays as safety net + tests — inline — commit: pending
- T4 [S1] Backend: graceful shutdown (executor waits, server.shutdown=graceful, compose stop_grace_period) and startup recovery of PROCESSING sessions (requeue if the original exists, else ERROR ANALYSIS_INTERRUPTED) + tests — inline — commit: pending
- T5 [S2, S3, S4, S5] Web: errorCode messages ES/EN, 429 transient honoring Retry-After, longer client deadline, video player and video promises removed + tests — gentle-ai-worker — done (b7feebb), RED 44 failing -> GREEN 127/127, tsc + build OK
- T6 [S5, S6] Docs: `docs/PRIVACIDAD.md` inventory for Facilita RGPD; ARQUITECTURA, DESPLIEGUE, PENDIENTES, README retention texts — inline — commit: pending
- T7 [S1-S5] Independent verification — gentle-ai-verify — Risk: item 1 (irreversible deletion of user videos), item 4 (shutdown/requeue concurrency)

## Log

- L1: "Hagamos de la R1 a la R4 y la opción de borrado de momento vamos con la A que es lo más sencillo. respecto a la proteccion de datos vamos con lo de facilita rgpd"
- L2: Exploration (gentle-ai-explore): AnalysisRunner catches every exception into markAsError without a reason; RestTemplate read timeout 10 min; executor has no shutdown wait; no startup recovery; Python returns 422 `detail` (Spanish text) for VideoRejected and 500 otherwise; no "person not detected" path (a video without pose ends FINISHED with 0 reps); only ffmpeg has a 300 s timeout, the MediaPipe loop has none; partial `_analyzed.mp4` left on failure; web 429 is final (`analysisRun.isTransient`), Retry-After not kept on ApiError; AnalyzeScreen and ResultSheet load `/video/download/{id}` after FINISHED.
- L3: Design decisions (parent): the time limit lives in Python (`PWR_MAX_ANALYSIS_SECONDS`, default 600) so the CPU work actually stops; backend read timeout = limit + 120 s; web deadline 30 min (queue wait included). Annotated video generation stays for now (follow-up: skip it to save CPU, nobody sees it under option A).
- L4: Console crashed; the three workers had done 0 turns and no edits; relaunched unchanged.
- L5: T1 done (ea65333). Worker notes: the deadline is only checked inside the frame loops, so ffprobe/ffmpeg (300 s each) and the final re-encode can push wall time past PWR_MAX_ANALYSIS_SECONDS; the backend read timeout (720 s) can then fire while Python keeps working. A video that opens with zero readable frames is VIDEO_UNREADABLE. Missing ffmpeg with PWR_REQUIRE_FFMPEG stays 500. Messages are Spanish; the web localizes by code.
- L6: T5 done (b7feebb). Worker notes: the /app English text lives in `analysisErrorMessage(code)` (messageFor is keyed by HTTP status); a 429 neither counts toward nor resets the failure counter; on the client deadline the landing shows the ANALYSIS_TIMEOUT message, /app keeps its "taking too long" text; `processedVideoUrl` removed from the client.
- L7: T2-T4 worker done: 123/123 (RED per task: missing error_code column, uncaught HTTP exceptions, files kept, 200 instead of 404, interrupted tasks, sessions left PROCESSING). Deviations: (a) /video/download answers 404 for any FINISHED/ERROR session even if a failed delete kept a path; (b) recovery skips PROCESSING sessions uploaded after the recovery bean was created (no double analysis); (c) a Python 422 with ANALYSIS_INTERRUPTED/ANALYSIS_FAILED counts as unknown -> ANALYSIS_FAILED; (d) on ERROR the backend deletes only stored paths, Python removes its partial output. Risks: V2 ran only on H2 (parent runs it on PostgreSQL in the end-to-end check); files are deleted inside the transaction before commit; compose does not set PWR_ANALYSIS_READ_TIMEOUT_SECONDS / PWR_MAX_ANALYSIS_SECONDS.
