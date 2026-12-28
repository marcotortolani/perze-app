---
bump: patch
---

## Técnico

### `Modal` no falla al renderizar en el servidor y los e2e vuelven a pasar

Sin migración ni dependencias nuevas.

- **`src/components/modal.tsx`**: Next renderiza también en el servidor las rutas interceptadas (`/add`, `/accounts/new`), y ahí `document.body` no existe: el render fallaba con `document is not defined`. Ahora devuelve `null` sin DOM, igual que `Overlay`.
- **`e2e/modal-portal-orphan.spec.ts`**: la pastilla de avisos de Next en desarrollo tapaba el tab "Movim." y el test fallaba siempre. Se oculta en ese test; el click sigue siendo real, que es lo que detecta un overlay huérfano.
- **`playwright.config.ts`**: el proyecto PWA compila con `pnpm build`, que también genera `public/sw.js`. Con `next build` los tests usaban un service worker viejo y fallaban los cuatro.
- **`e2e/pwa-offline-add.spec.ts`**: la cuenta se elige dentro del panel; el selector encontraba primero el botón de atrás.
