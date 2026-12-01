# Faster video analysis

Cut the analysis time of a squat/jump video, measured on the 45º sample locally and in Docker with the VPS CPU quota, without changing the results the user sees beyond agreed tolerances.
Branch: `feat/faster-analysis` (from main 9183f94) · Runner: `cd PYAnalysisService && .venv/Scripts/python -m unittest discover -s tests` (113 OK, 2 skipped) · Docker image `pwrmetrics-analysis` (compose `cpus: 2`). Engram mirror: unavailable (no memory tools in this session).

## Specs

- S1 "Busca la manera de agilizar el procesado del video" — measure where the time goes (normalization, pose per frame, drawing/writing the annotated video, final re-encode) before changing anything; every speed-up is justified by a measurement.
- S2 (from the agreed next task, `docs/PENDIENTES.md`) "limitar los hilos a la cuota de CPU; medir el vídeo a 45º con 2 CPU; hacer que el límite de 600 s también cubra la recodificación final, o directamente dejar de generar el vídeo anotado, que nadie ve".
- S3 Results stay correct: the 45º sample (190 kg, 178 cm, `videoTest/WhatsApp Video 2026-05-15 at 20.30.40.mp4`) keeps totalReps 2 / validReps 2 with the unrack ignored; any change that moves rep counts or velocities beyond a stated tolerance is a product decision for the user, not applied silently.

## Tasks

- T1 [S1, S2] Profile: per-phase timing on the 45º sample, locally and in Docker with `--cpus 2`, plus the candidate variants (no annotated video, thread limits, lower normalization resolution, pose model complexity 1 vs 2), each with its rep/velocity results — inline (scratch harness) — done, numbers in L3-L4 (no repo change)
- T2a [S2, S3] Drop the annotated video in squat and jump analyzers: no drawing, no VideoWriter, no make_browser_playable; `processedVideoFilePath` null; remove helpers left unused; results identical + tests — gentle-ai-worker — done (b8e54b8)
- T2b [S2, S3] Model complexity 1 and/or frame skipping — deferred by the user until more videos (L7); kept in docs/PENDIENTES.md
- T3 [S2] Deadline covers normalization: ffprobe/ffmpeg get min(FFMPEG_TIMEOUT_SECONDS, remaining budget) and running out of budget there is ANALYSIS_TIMEOUT (not VIDEO_UNREADABLE); checked before opening the pose model + tests — gentle-ai-worker (with T2a) — done (b8e54b8)
- T4 [S1-S3] Docker re-measurement and docs (ARQUITECTURA, PENDIENTES) — inline — done (186.5 s in Docker, docs in this commit)

## Log

- L1: "Vamos dandole a eso que aun no tengo el vps. Yo voy haciendo lo de privacidad. Busca la manera de agilizar el procesado del video"
- L2: Context: 45º sample took ~4-6 min locally (Windows venv, 6 cores), 209 s in Docker (OpenCV 5.1) and 21 min in Docker on a frozen VM (beta-robustness L15). The analysis container sees nproc=6 with `cpus: 2`. Pose runs with `model_complexity=2` (heavy, chosen for 45º robustness in squat-45-velocity S1). Squat and jump analyzers draw landmarks/text on every frame, write an mp4v VideoWriter and re-encode it with libx264 (`make_browser_playable`); under option A nobody sees that video. Normalization: ffmpeg libx264 `-preset veryfast`, scale filter at video_normalizer.py:111.
- L3: T1 run inline (workers stall on multi-minute commands without output); scratch harness outside the repo (gentle-shell tmp/pwr-bench/bench.py) wraps phases and swaps variants at runtime, no repo change. Local Windows, 6 cores, 45º sample normalized to 478x850 @ 59.94 fps, 1867 frames:
  base 209.2 s (pose 178.0, normalize 8.8, reencode 9.1, write 4.0, decode 2.1, draw 0.8) -> 2/2, 0.513/0.704 m/s
  noannot 192.7 s (pose 178.3) -> identical result
  noannot+s720 191.6 s -> identical (source already below 720p)
  noannot+c1 75.9 s (pose 61.7) -> 2/2 but 0.478/0.507 m/s (rep 2 -28%)
  noannot+s720+c1 75.1 s -> same as c1
  Conclusion: pose inference is 85% of the time; dropping the annotated video is free (-8%, identical results); model complexity 1 is 2.75x faster but changes velocities (product decision). Next: frame skipping (skip2) locally and Docker --cpus 2 with/without thread limits.
- L4: More variants (same sample). Local: noannot+skip2 103.1 s -> 2/2, 0.418/0.675; noannot+skip2+c1 42.7 s -> 2/2, 1.549/0.398 (broken). Docker --cpus 2 (container still sees 6 CPUs): noannot 189.1 s -> 2/2, 0.324/0.710; noannot+threads2 185.7 s -> same result (-2%); noannot+skip2+threads2 100.6 s -> 2/2, 0.319/0.561. Conclusions: MediaPipe pose is effectively single-threaded (2 CPUs ~= 6 cores), so thread limits are not a speed lever; dropping the annotated video is the only change with identical results; frame skipping (-48%) and model complexity 1 (-64%) change velocities and need a product decision; velocity is already fragile across environments (rep 1 0.51 local vs 0.32 Docker with identical frames).
- L5: Parent decision (within S2/S3): implement now the result-neutral changes — drop the annotated video in both analyzers (T2a) and make the deadline cover normalization (T3). Ask the user about complexity 1 / frame skipping.
- L6: T2a+T3 by gentle-ai-worker (RED 10 failures -> GREEN; suite 114 OK after the parent removed the now-unused video_paths.py and its test with git rm). Committed b8e54b8. 45º sample with the new code: local 194.7 s (was 209.2) -> 2/2, 0.513/0.704 identical; Docker --cpus 2 186.5 s (was ~200 with annotation, 189.1 noannot variant) -> 2/2, 0.324/0.710 identical to the previous Docker result. Docs updated (ARQUITECTURA performance + normalization, PENDIENTES). T2b stays blocked on the user's decision.
- L7: User: "Si vamos a dejarlo hasta que tenga más videos. Levantame los servicios que quiero ver la página". T2b deferred (stays in PENDIENTES); merge of feat/faster-analysis not yet requested.
