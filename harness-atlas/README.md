# Harness Atlas

An independent, interactive catalog of 20 wire harness protection products across five families. Inspect a cutaway, choose a platform, and take a shortlist into a side-by-side comparison or a local consultation draft.

![Wire harness cutaway with braided sleeve, shield, insulation and copper strands](public/renders/harness.webp)

## Run locally

Use Node.js 24 and pnpm 11. From the repository root, run

```sh
cd harness-atlas
pnpm install --frozen-lockfile
pnpm dev
```

Open http://localhost:3000. The product data, typefaces, icons, studio renders and compressed models ship with the site. Running it requires no Blender installation, hosted asset account or external API.

## Inspect the models

- Drag the model or focus it and press the arrow keys. A tap or Enter rotates one step.
- Choose **Explode layers** to separate the parts. Use **Expand viewer** for zoom controls and Escape to close. Home or **Reset view** restores the original studio composition.
- On first interaction the viewer loads Three.js and the relevant compressed GLB. Idle product models render on input or resize. Reduced motion removes the camera transition. If WebGL is unavailable, the Blender render and the rest of the catalog remain usable.
- Thermal and EMI views are qualitative illustrations. They run only when opened, visible and motion is allowed at desktop widths. The study does not simulate measured exposure.

See the [Blender studio guide](tools/blender/README.md) for the original Python generator, editable scene creation, model naming and rendering instructions.

## Explore and compare

Catalog filters and comparison choices travel in the URL. Select up to six products across searches, open Compare and enable **Differences only**. The selector excludes products below the requested maximum continuous temperature, then scores the remaining products for application, installation stage and selected threats. Read **How the score works** before interpreting a result. Partial matches are possible.

The downloadable PDF includes product references and a source register. Consultation drafts stay in local browser storage by default. Restoring a saved draft is explicit. Anyone with access to the same browser profile could read it. Use fictitious details when testing on shared devices.

The optional JSONL inbox is for a trusted local Node.js development environment only. See [.env.example](.env.example). Keep both inbox flags disabled for public hosting. A static export has no inbox endpoint.

## Verify and release

```sh
pnpm exec playwright install --with-deps --only-shell chromium firefox
pnpm run verify
pnpm run verify:static
```

The first command installs browser dependencies on a development or CI host. The second runs ESLint, strict TypeScript, Vitest, the Next.js production build and Playwright. The last builds the static version, then runs the browser suite against the exported files using Python 3. Use a free port via `PLAYWRIGHT_PORT`. Playwright uses its own Chromium unless `CHROMIUM_PATH` is supplied.

| Destination | Build | Serve |
| --- | --- | --- |
| Next.js server | `pnpm run build` | `pnpm start` |
| Static hosting | `pnpm run build:static` | Publish the entire `out/` directory with directory-index support |

Run the build for the intended target last. Both targets use Next's build directory. Set `ATLAS_ORIGIN` to the deployment's absolute origin at build time to generate sitemap URLs. Leave it unset for local development. Use the `harness-atlas` subdirectory as the project root on monorepo hosts.

See [quality gates](QUALITY_GATES.md) for review and release checks.

## Data and rights

This educational portfolio is independent of Relats, distributors and standards bodies. Product names belong to their owners. The original 3D illustrations represent families and have no dimensional or certification authority. Check each record's source, current data sheet, applicable variant and standards directly with the manufacturer before engineering use.

The [sources page](app/sources/page.tsx) describes the reference material. [License notices](public/licenses.txt) cover Inter, IBM Plex Mono and Lucide. The existing educational, noncommercial project terms apply to the study.
