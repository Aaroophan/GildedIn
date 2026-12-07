# Original GildedIn visual restoration — local development build

## Source and goals

The provided **GildedIn-OG.zip** is the visual reference, especially `src/components/sections/Hero.tsx`,
`src/components/ui/TechCorners.tsx`, `src/components/ui/HeroScene.tsx`, `src/components/ui/GridBackground.tsx`,
`src/components/shell/Header.tsx`, and `src/app/globals.css`. The active app remains the provided Issues 1–20
modular monolith, with the original React server renderer, auth, owner scopes, and Atlas connection contracts.
This is a high-fidelity *adaptation of the original visual identity*, not a claim that the original legacy personal
portfolio component tree, user data and old service endpoints can safely be reused byte-for-byte.

## Implementation

- **Homepage:** OG dossier card with animated full-size technical brackets, case-file hex ID, handwritten greeting,
  scanning accent, pointer tilt, Oswald headline and progressive letter overlay; static platform content remains server-rendered.
- **Three.js:** Actual deferred WebGL renderer using core wireframe icosahedrons, three blue orbital torus rings,
  optional authorized scene graph, grid and particles. Must stop/pause on hidden tabs, dispose on route change,
  and fall back to a CSS grid when WebGL fails or motion is off. No custom shaders or owner-supplied code.
- **Original corners:** Four independently changing L-shaped lines, quarter-rem dimensions and variable delay;
  decorative only, still visible without JS, do not obscure semantic keyboard focus.
- **Brand:** Dark `#000e23`, electric blue `#0f73ff` decorative accents, paired accessible text colors, intentional
  light variant, Oswald/Roboto role fallbacks, blue technical diagnostics and responsive fixed header.
- **Published portfolio:** case-file treatment and technical panels, still entirely sourced from the approved
  immutable public release and the current live authorization/suppression gate. No private draft reads.
- **Owner/editor/login:** visual restoration applied without changing OAuth/CSRF checks, update routes, quotas,
  draft revision flow, admin access, publication or moderation semantics.

## Reproducible local verification

```powershell
npm ci
npm run check:routing
npm run check:og-ui
npm run typecheck
npm run build
npm run dev
```

Review `/`, `/login`, `/directory`, `/dashboard`, `/dashboard/onboarding`, a real owner editor page,
`/<published-slug>`, and an approved project detail on Windows Chrome and Edge.

**Mandatory manual browser checks** (not yet evidenced in this artifact):

1. Take a screenshot beside the supplied OG homepage at desktop 1440px, laptop 1024px and mobile 375px.
2. With DevTools Network, confirm that Three.js loads after first paint (only when animations are allowed),
   and the orbited three-ring hologram is visibly present. No WebGL or 2D device must still show text.
3. Hover or focus OG dossier/cards to observe independent corner animation; verify motion Off/reduced-motion
   disables animation, not focus visibility or navigation.
4. Confirm all links, sign-in provider actions, dashboard ownership, draft editor, preview, release publishing,
   current policy disable and admin authorization remain unchanged with two synthetic tenants.
5. Test 320px width, keyboard-only traversal, 200%/400% zoom, screen reader heading order, and visible focus.
6. Confirm no personally identifying legacy assets or private source paths appear on public homepage or bundle.
7. Record real Chrome/Edge errors, long-task/frame budget, Lighthouse/Web Vitals and GPU context-loss results.

Existing `.env` is unchanged. **No real MongoDB write, OAuth sign-in or provider deployment was run here**.
These are source-only and synthetic tests until real browser/host proofs are captured.
