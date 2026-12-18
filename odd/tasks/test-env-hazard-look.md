# TEST environment look: industrial hazard stripes

The TEST app (`NEXT_PUBLIC_PERZE_ENV=dev`, `isTestEnv`) must be recognisable at a glance: installed PWA icon and the opened app use the yellow/black hazard-tape idea. Production is unchanged. Branch `feat/test-env-hazard-look`.

## Specs

- S1 Marco (2026-12-18): "Para el entorno de test y el deploy de test quiero que la app tenga otra estetica, en algun lado usaste una banda amarilla y negra como se usa de warning o alerta a nivel industrial, quiero que usemos esa idea, al instalar la pwa de test que use un icono asi, que al abrir la app tenga la estetica diferenciada, un detalle, para reconocer facilmente que estamos en la app de test"
- S2 Today (#096): `src/components/test-mode-band.tsx` draws a sticky top band with `repeating-linear-gradient(135deg, var(--env-dev) 0 14px, var(--env-dev-ink) 14px 28px)` (the hazard stripes Marco means); `src/lib/env/perze-env.ts` (`ENV_DEV_HEX = "#fab219"`, `TEST_TITLE_PREFIX`); `src/app/manifest.ts` TEST manifest uses only `/icons/icon-test.svg` (a flat yellow square with the Z mark, no stripes, SVG only: iOS home screen and many Android launchers need PNG, incl. `apple-touch-icon`); theme_color yellow in TEST.
- S3 Scope decided by the parent from S1: (a) a TEST icon set with hazard stripes (the Perze mark on yellow/black diagonal hazard tape, readable at 48 px): PNG 192/512 any + maskable (safe zone) + apple-touch-icon 180, generated reproducibly from one SVG source with a committed script using tools already in the repo (check devDependencies, e.g. sharp; no new dependency without saying so in the report); manifest and layout metadata use them only in TEST; (b) "un detalle" when the app opens in TEST: keep the top band and add ONE more hazard-tape detail that does not hide content or reduce usability (e.g. a thin hazard strip above the bottom navigation / safe-area bottom edge, and the PWA splash `background_color` in TEST yellow-black consistent with the icon). Respect safe areas, dark/light themes, reduced motion (no animation needed). Nothing changes when `isTestEnv` is false.
- S4 Marco (2026-12-18): "Si la pantalla de carga tambien, todas las de test para que no haya confusion, el favicon tambien"

## Tasks

- T1 [x] (3f13ba9) S1-S3 Implement (a) and (b) with tests (manifest in TEST vs prod: icons, colors; layout icons/apple-touch-icon in TEST; the detail renders only in TEST). Screenshots of TEST mode (mobile and desktop) saved under /tmp/perze-test-look/ for the PR. Route: worker. Risk: none (visual, gated by env).
- T2 S4 In TEST every loading/splash screen and the favicon use the hazard look too: iOS `apple-touch-startup-image` splash images (all sizes/orientations perze ships today, and light/dark if it ships both), Android splash already yellow (check it matches), the browser favicon (`favicon.ico`/`icon` metadata, any `src/app/icon*` or `public/favicon*`), and any other app icon or loading screen that shows in TEST (e.g. a loading.tsx/boot splash in the app, shortcuts icons if they show the brand). Generated from one source with the existing script where possible. Production unchanged. Tests for the TEST/production metadata. Route: worker. Commit: a1c87c4 (brand favicon moved from src/app/ to public/ so it no longer precedes the TEST one).

## Log

- L1 Marco (2026-12-18): see S1.
- L2 Marco (2026-12-18): "Si la pantalla de carga tambien, todas las de test para que no haya confusion, el favicon tambien"
