# Harness Atlas review and release

Use a branch based on `projects`. Keep engineering data attribution, browser-local drafts and optional 3D interaction intact. Record review evidence in the pull request and leave the merge to the maintainer.

## Ownership and handoff

| Area | Primary files | What to review |
| --- | --- | --- |
| Product art | `tools/blender/atlas.py`, `public/models/`, `public/renders/` | Camera, silhouette, visible layers and naming. Keep the generated scene local. |
| Viewer | `components/Viewer.tsx`, `components/three/`, `lib/shaders.ts` | WebGL loading, motion preferences, input, disposal and fallback |
| Catalog and sources | `app/`, `components/`, `data/`, `lib/catalog.ts` | Source links, matching and explanation of partial matches |
| Tools | Selector, comparison, consultation and PDF | Selection across pages, keyboard navigation, privacy and error states |
| Independent review | `tests/` and browser screenshots | Reproduce defects, send exact route and viewport to the owner, and rerun the affected checks |

## Repeatable checks

1. Install the locked dependencies and Playwright browsers as documented in the README. Use a clean checkout and keep both inbox flags off.
2. Run `pnpm run verify`. Run `pnpm run verify:static` to check the deployable export. The browser checks cover Chromium and Firefox, Chromium WebGL and mobile touch. The optional local JSONL handler is unit-tested with mocked writes.
3. Inspect the home and affected routes at 1440 × 900, 1024 × 768 and 390 × 844. Check rotation, layer separation, reset and fullscreen. Check the reduced-motion poster, blocked WebGL, browser errors and keyboard focus. Scan for serious accessibility violations with contrast checks enabled.
4. Test a cross-family comparison through reload, the selector's highest temperature, local save, explicit restore, a blocked storage write and PDF download. New tests belong with fixes.
5. Record the commit, commands, counts, screenshots, deployment audience and remaining limits in the PR. Keep credentials, local drafts, personal paths and test output out of Git.

## Deployment

The project verification workflow checks both targets and packages the static site for review. No workflow merges or publishes to a public origin. For a static preview, serve the complete export at the host root. Confirm a direct visit to a product detail page and a link containing comparison selections. For a Node deployment build fresh with `pnpm run build` before starting the server. If a release regresses, restore the previous verified deployment and reproduce the defect on a branch.

## Decisions to preserve

- The first frame is a Blender render. The live model uses reduced geometry with the same camera and named layer groups. This keeps the first view useful on limited devices.
- The catalog order alternates families to show construction differences. Ratings below the requested temperature are excluded before scoring. Bundling alone conveys no abrasion rating.
- A local draft success message requires a successful write. Draft contents never belong in query strings. Only catalog selections and non-personal route defaults may travel between tools.
- Treat the historical design briefs and release notes under `docs/` as context. Current behavior and checks are described here and in the project README.
