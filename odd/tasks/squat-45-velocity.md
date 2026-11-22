# Squat: 45º camera and per-rep velocity on the video

Make the squat analysis robust to videos filmed at 45º, report real velocity in m/s using the user's height, and draw each rep's velocity on the annotated video.
Branch: `fix/review-advisories`. Sample videos: `PYAnalysisService/samples/` (gitignored, never committed).

## Specs

- S1: "Se puede ajustar el video para que pille mejor el modelo cuando el video está a 45º en vez de grabado de lateral?" — decision: "Ángulos en 3D + refactor con tests (recomendado)": knee/hip angles and depth come from MediaPipe `pose_world_landmarks` (3D, metres), with 2D aspect-corrected image landmarks only as fallback; a more precise model; a side choice that does not flip frame to frame; the rep logic moves out of the frame loop into a pure module with unit tests (as `jump_metrics.py`). Side-on videos must keep working.
- S2: "Quiero añadir también la velocidad de la repetición en el video" — decision: "m/s reales con tu altura (recomendado)": per-rep concentric velocity in m/s = vertical displacement of the bar proxy (shoulder) from the bottom of the rep to lockout, converted with a pixel→metre scale from the user's height (`jump_metrics.meters_per_pixel`), divided by the ascent time. The squat analysis receives `heightCm` (the API already forwards it). Without a height, velocity is null (never 1/s mixed with m/s). `concentricVelocity` / `avgConcentricVelocity` change meaning from 1/s to m/s: every consumer that labels them "1/s" switches to "m/s".
- S3: decision: "Última rep, fija hasta la siguiente": the annotated video shows the last finished rep, e.g. "REP 3 · 0.52 m/s", large, until the next rep finishes.
- S4: decision: "Sí, de lado y a 45º": thresholds are tuned against the user's real videos in `PYAnalysisService/samples/` once provided.

## Tasks

- T1 [S1] Pure squat module (angles from world landmarks with fallback, stable side, state machine, depth) + tests; analyzer uses it; model complexity 2 — gentle-ai-worker — done (f3c61cd)
- T2 [S2, S3] Velocity in m/s from shoulder displacement and height; `heightCm` reaches the squat analyzer; overlay of the last rep — gentle-ai-worker (after T1) — done (f3c61cd)
- T3 [S2] Web: send the profile height for squats, "1/s" → "m/s" labels (app pages, resultSummary, landing analyze screen) — inline — done (f3c61cd)
- T4 [S4] Tune thresholds with the sample videos — 45º sample available (L4), side-on sample pending — commit: pending
- T5 [S1-S4] Docs (ARQUITECTURA algorithm and velocity, PENDIENTES "Velocidad real") — inline — commit: pending

## Log

- L1: "Se puede ajustar el video para que pille mejor el modelo cuando el video está a 45º en vez de grabado de lateral? Quiero añadir también la velocidad de la repetición en el video"
- L2: Decisions (ask_user_question): 45º "Ángulos en 3D + refactor con tests (recomendado)"; unit "m/s reales con tu altura (recomendado)"; video "Última rep, fija hasta la siguiente"; samples "Sí, de lado y a 45º".
- L3: Exploration (gentle-ai-explore): angles are 2D on normalized coords without aspect correction (squat_analyzer.py:39-51, 140-141); side chosen per frame by visibility, no hysteresis (:111-137); thresholds 150/160/+15 hard-coded (:157, :192, :206); velocity = 1/ascent time (:171-172); depth `hip_y > knee_y` (depth.py:10); `main.py:29-33` does not pass heightCm to the squat analyzer; single-pass drawing, rep velocity known at :172 before the overlay (:213-218); no squat-analyzer tests.
- L4: User ground truth for videoTest/WhatsApp Video 2026-05-15 at 20.30.40.mp4: "este video es a 45º"; "Son 2 repes, pero no he cortado el unrack y lo cuenta como una repe"; "190kg y 178cm". No side-on sample yet: "Ahora no tengo otro vídeo, ya lo haremos". Target: totalReps 2, validReps 2, unrack ignored.
- L5: User: "Busca un buen sitio donde remarcar que las repeticiones se cuentan cuando la cadera rompe la paralela de la rodilla, normativa ipf" -> done (uncommitted, in web/src with T3): first squat tip in /analizar (ES/EN) and /app/analyze, first landing FAQ item. Note: the analyzer compares joint centres (hip centre below knee centre), stricter than IPF (hip crease below top of knee).
- L6: Session closed for the day; services stopped. Worker task mwe40nts-2-2pf1 (T1+T2) asked to wrap up with green tests. Resume: read this file, `git status`, check PYAnalysisService changes, run Python tests and the 45º sample (target 2/2, unrack ignored, weight 190, height 178), then commit T1-T3 together; T4 waits for a side-on sample; then switch the "Graba de lado" tips to "de lado o a 45º" if the sample passes.
- L7: Resumed. Python 90 OK (2 ffmpeg skips), web 82/82 + tsc. 45º sample end to end (API on local PostgreSQL, 190 kg, 178 cm): FINISHED, totalReps 2, validReps 2, unrack ignored, 0.51 and 0.70 m/s (avg 0.61), estimated RM 202.7. User: "En el video que tenemos deberían salir 2 repeticiones. Intentaré conseguir más para seguir con el testing"; "si los cambios que hemos hecho son buenos guarda todo". T1-T3 committed (f3c61cd). Pending: T4 (side-on and more samples from the user), T5 docs, tips wording.
