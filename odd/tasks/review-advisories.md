Objective: fix the still-valid user-facing bugs (A1-A6) and dependency advisories found by the per-slice reviews of feat/pwrmetrics-web; log the rest in `docs/PENDIENTES.md`.
Branch: fix/review-advisories (on feat/pwrmetrics-web 727ec85) · Delivery: ask-on-risk · Runners: `npm test` (web, vitest), `./mvnw test` (BEPerfectSquat), `.venv/Scripts/python -m unittest discover -s tests` (PYAnalysisService).

## Specs

- S1 (A1) "Vídeos de ancho o alto impar fallan": `min(1080,iw)` keeps odd sizes and libx264/yuv420p rejects them; the normalized size must always be even.
- S2 (A2) "Cancelar mientras se consulta el estado no cancela": a cancelled analysis must never end as done or overwrite a newer run's state; the poll and its sleep honor the abort signal and release their listener.
- S3 (A3) "Un solo fallo puntual en esa consulta da por fallido el análisis": a transient poll failure is retried; only repeated failures end the analysis.
- S4 (A4) "Si la subida recibe una respuesta que no es JSON, se queda en "subiendo" para siempre, y no hay tiempo de espera máximo": a non-JSON response rejects with an ApiError, a pre-aborted signal rejects immediately, and requests have a timeout.
- S5 (A5) "Inicio dice "No sessions yet" si la carga falla o tarda": Home shows loading and error states distinctly from the empty state.
- S6 (A6) "si falla un borrado durante la vuelta atrás con la cola llena, la sesión se queda en PROCESSING para siempre o el vídeo queda huérfano": the queue-full rollback always returns the session to WAITING and never leaves an untracked file.
- S7 (B) vitest 2.1.8 -> 2.1.9 (CVE-2025-24964); vite 5.4.11 -> 5.4.21 (dev-server advisories).
- S8 "Lo demás lo apunto en `docs/PENDIENTES.md`": remaining STILL advisories are recorded there.

## Tasks

- T1 [S1] inline — normalizer even dimensions + test — done (6390d3a), RED 2 failures -> GREEN 56 (2 ffmpeg tests skipped: no ffmpeg locally)
- T2 [S4] inline — web client parse guard, pre-aborted signal, timeout + tests — done (4d0c43e), RED 6 -> GREEN 48
- T3 [S2, S3] inline — AnalysisContext abort-safe polling with retry + tests — done (f774ab3), 10 new tests GREEN; no RED (tests written with the extracted module)
- T4 [S5] inline — Home loading/error states — done (dbf4a30), RED 4 -> GREEN 62
- T5 [S6] inline — backend queue-full rollback robustness + tests — done (30b48ef), RED 2 -> GREEN 74/74
- T6 [S7] inline — dependency bumps, lockfile regenerated — done (662b04d), 62 tests + tsc + vite build green
- T7 [S8] inline — PENDIENTES.md — done (de2c57c)
- T8 [S6] inline — verifier blocker-class advisory: rollback row resurrected by the session cascade — done (ef4d568), RED (JPA test) -> GREEN 76/76

## Log

- L1 (2026-11-06) "Dale caña torete" — answering the proposal: "arreglar ahora A1–A6 y las dependencias de B, cada fix con su test, en commits por unidad. Lo demás lo apunto en `docs/PENDIENTES.md`."
- L2 Source of findings: `D:\Claudio\PowerMetrics-worktrees\review-notes\*.md` (approved per-slice reviews, advisories only), triaged against 727ec85.
- L3 T2: AbortSignal.any/timeout replaced by a hand-composed AbortController because they need Safari 17.4+ (older iPhones) and ignore vitest fake timers.
- L4 T3: the run logic moved to `web/src/hooks/analysisRun.ts` (pure, node-testable); the provider funnels every setState through an `!signal.aborted` guard. Transient = ApiError status 0 or >= 500, up to MAX_POLL_FAILURES (3) in a row.
- L5 T5: when the rejected upload's file cannot be deleted, its Video row is kept with `session = null` so VideoRetentionJob still purges the file; the session is saved as WAITING in a `finally`.
- L6 T6: `@napi-rs/lzma-linux-x64-gnu` is a declared optionalDependency of rollup 4.66.0 in the npm registry manifest, so the lockfile advisory was a false alarm. Added react-router-dom 6.28.0 -> 6.30.6 (high, production XSS via open redirect) beyond S7; the remaining audit findings need major upgrades and are listed in PENDIENTES.
- L7 Not verified: the new ffmpeg scale expression was never run by a real ffmpeg (none installed locally); the Docker image or an iPhone test must confirm it.
- L8 Independent verifier (scratch clones, H2 probes): S2-S8 PASS, S1 UNVERIFIED (no ffmpeg; expression judged valid), no blockers. Pre-existing at 727ec85: `videoRepository.delete(video)` is undone because loading the Video loads its AnalysisSession, whose `@OneToOne(mappedBy, cascade = ALL)` re-persists it; the retry then hits the unique key on VIDEO(SESSION_ID) (500). Fixed with a JPQL `deleteRowById` (T8); the verifier probe became `VideoServiceRollbackTest` (@SpringBootTest, H2).
- L9 PR #5 merged feat/pwrmetrics-web into main (a783ea4) at the user's request ("Pues integra", option "PR ahora, fixes después").
- L10 Native review of 727ec85..ef4d568 (4 lenses): approved, 9 advisories (notes: review-notes/fixes-727ec85-ef4d568.md). Two were regressions of this branch and are fixed: the regenerated lockfile had lost `resolved`/`integrity` on 78 of 149 entries (rebuilt from main's lockfile with only the three targeted upgrades, 0 missing), and the fixed 15-minute upload timeout would abort a working 200 MB upload on a ~1 Mbit/s uplink (now a 60 s stall timeout reset by progress). Rollback double-failure edge cases and the test's global purge went to PENDIENTES.
