# Landing integration

Integrate the standalone landing from `powermetrics-web/powermetrics-web/` (React + Tailwind v4, JSX) into `web/`.
Branch: `fix/review-advisories` (work continues on the current branch). The source folder stays untouched and untracked.

## Specs

- S1: "Quiero que integres lo que hay en esa carpeta con lo que tenemos" — the landing sections (Nav, Hero, Strip, HowItWorks, Metrics, Community, Faq, FinalCta, Footer) live inside `web/`.
- S2: Route decision: "Landing en / y la app en /app" — `/` shows the landing; every app screen moves under `/app` (welcome and profile included); unknown paths fall back to `/`.
- S3: Code decision: "Haz lo que creas mejor. Mi idea de momento es tener separado web de app móvil ya que lo de la app quedará parado una temporada" — port to TypeScript with the existing `--pm-*` CSS tokens; no Tailwind, no new dependencies.
- S4: Language decision: "Landing bilingüe, app en español" — the landing keeps its ES/EN switch (browser language, saved in localStorage); the app stays in Spanish.
- S5: Folder decision: "Dejarla sin tocar" — `powermetrics-web/` is neither modified, deleted nor committed.
- S6: Landing CTAs (`#start`, `#top` placeholders) lead to the app at `/app`. Superseded by S7 for the squat CTA.
- S7: "he introducido una nueva pantalla que irá después del click a analiza tu sentadilla" — port `powermetrics-web/powermetrics-web/src/pages/Analyze.jsx` to `web/` at `/analizar` (route as in the source), with the source's updated Nav (`minimal` outside the landing), Hero, Footer, `content.js` texts and scroll handling (top on page change, anchor when the URL has `#section`). The landing CTAs that lead to the analysis go to `/analizar`, as in the source.
- S8: The source `src/api/analysis.js` assumes a non-existent contract (`POST /api/analysis` → jobId). Its own CLAUDE.md says "Conectar `src/api/analysis.js` con los endpoints reales de Spring Boot": the screen uses the real backend through the existing `web/src/api/client.ts` flow (create session → upload video → poll), reusing `uploadRules.ts` / `errors.ts` / `analysisRun.ts` limits and messages; no demo/mock mode, no `VITE_API_URL`.

## Tasks

- T1 [S2] Move app routes under `/app` and update every internal link/redirect — inline — commit: e9713e9 (done)
- T2 [S1, S3, S4, S6] Port the landing to TS + CSS at `/` — inline — commit: e9713e9 (done)
- T3 [S1-S6] Docs (ARQUITECTURA, PENDIENTES), typecheck, tests, build — inline — commit: e9713e9 (done)
- T4 [S7, S8] Port the Analyze screen at `/analizar`, connected to the real API, plus the source's Nav/Hero/Footer/content changes — inline (worker preparation unavailable) — commit: 095b411 (done)

## Log

- L1: "Te he dejado una carpeta /powermetrics-web con cosas del front para cambiar. Quiero que integres lo que hay en esa carpeta con lo que tenemos"
- L2: Decisions (ask_user_question): route "Landing en / y la app en /app"; code "Haz lo que creas mejor. Mi idea de momento es tener separado web de app móvil ya que lo de la app quedará parado una temporada"; language "Landing bilingüe, app en español"; folder "Dejarla sin tocar".
- L4: "Revisa de nuevo la carpeta /powermetrics-web, he introducido una nueva pantalla que irá después del click a analiza tu sentadilla. Haz los cambio, vuelve a levantar los servicios y seguimos mastodonte"
- L3: T1-T3 done in e9713e9: tsc ok, vitest 69/69, vite build ok. Not checked in a browser.
- L5: T4 done inline in 095b411: tsc ok, vitest 80/80, build ok. Copy corrected: 500 MB -> 200 MB, "no se guarda" -> 7-day retention (also in FAQ). Not checked in a browser nor with a real upload.
