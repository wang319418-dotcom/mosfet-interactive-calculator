# MOSFET Interactive Calculator

**Interactive Semiconductor Device Analysis Tool**

An interactive web tool for analyzing MOSFET DC characteristics with the
long-channel square-law model. Enter device parameters and bias voltages to
get the operating point, operating region, small-signal parameters, and
real-time transfer (ID–VGS) and output (ID–VDS) characteristics.

Designed for undergraduate and graduate semiconductor device courses. All
computation runs in the browser — no backend, database, or API required.

## Features

- **NMOS and PMOS** support with a consistent, documented sign convention
- **Parameter settings**: threshold voltage (VTH/VTP), transconductance
  parameter Kn/Kp (enter in A/V² or mA/V²), channel width W and length L
  (µm, reference), VGS, VDS, and channel-length modulation λ (V⁻¹)
- **Operating point calculator**: drain current ID, overdrive voltage VOV,
  operating region (Cutoff / Linear / Saturation) with judging conditions,
  transconductance gm, small-signal output resistance ro, and a full
  step-by-step calculation trace
- **Transfer characteristics (ID–VGS)**: configurable sweep start/stop/step,
  fixed-VDS control, VTH reference line, operating-point marker, tooltips
- **Output characteristics (ID–VDS)**: multiple VGS curves (add/remove),
  linear/saturation boundary locus (VDS = VOV), operating-point marker,
  configurable sweep range, tooltips
- **Formula & learning section**: equations and physical meaning per region
- **Extras**: light/dark mode, responsive layout, preset examples,
  reset-to-default, CSV export of curve data, PNG chart export,
  calculation history, input validation (no NaN/Infinity results)
- **Unit tests** (Vitest) covering formulas, region boundaries, PMOS
  convention, λ = 0 ideal model, and unit conversion

## Calculation Model

Long-channel square-law model. Definitions for NMOS:

- `Kn = μn·Cox·(W/L)` [A/V²] — **W/L is already included in Kn**, so W and L
  in the UI are informational and are never multiplied in a second time.
  To model a geometry change, scale Kn proportionally to W/L.
- `VOV = VGS − VTH` (overdrive voltage)

| Region | Condition | Drain current |
| --- | --- | --- |
| Cutoff | `VGS ≤ VTH` | `ID = 0` |
| Linear / Triode | `0 ≤ VDS < VOV` | `ID = Kn·[VOV·VDS − VDS²/2]` |
| Saturation | `VDS ≥ VOV` | `ID = (Kn/2)·VOV²·(1 + λ·VDS)` |

Channel-length modulation λ is applied in saturation only. With `λ = 0` the
model reduces exactly to the ideal square-law model.

Small-signal parameters:

- Saturation: `gm = Kn·VOV·(1 + λ·VDS)`, `ro = 1/(λ·ID,ideal)` where
  `ID,ideal = (Kn/2)·VOV²` (equivalently `ro = (1 + λ·VDS)/(λ·ID)`);
  `λ = 0` gives `ro = ∞`.
- Linear: `gm = Kn·VDS`.
- Cutoff: `gm = 0`, ro not applicable.

### PMOS sign convention

The UI accepts signed terminal voltages (VGS, VDS are negative in normal
PMOS operation) and converts internally to magnitudes:

- `VSG = −VGS`, `VSD = −VDS`, threshold magnitude `|VTP|`
- `Kp = μp·Cox·(W/L)`
- The same three region equations apply with (VSG, VSD, |VTP|, Kp)
  substituted for (VGS, VDS, VTH, Kn)
- ID is reported as a positive magnitude flowing from source to drain
- Charts plot the magnitude axes VSG / VSD for PMOS

Reverse drain bias (VDS < 0 for NMOS, VSD < 0 for PMOS) is outside this
first-order model and returns ID = 0 with a warning.

## Tech Stack

- [React 18](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/)
- [Vite](https://vitejs.dev/) build tooling
- [Tailwind CSS](https://tailwindcss.com/) styling (class-based dark mode)
- [Recharts](https://recharts.org/) charts
- [Lucide](https://lucide.dev/) icons
- [Vitest](https://vitest.dev/) unit tests

## Getting Started

Requirements: Node.js 18+ and npm.

```bash
# install dependencies
npm install

# start the dev server (http://localhost:5173)
npm run dev

# run unit tests
npm test

# production build into dist/
npm run build

# preview the production build
npm run preview
```

## Usage

1. Choose **NMOS** or **PMOS** (signs flip automatically to keep an
   equivalent operating point).
2. Edit device parameters and bias voltages — results and charts update in
   real time. Switch Kn/Kp between mA/V² and A/V² with the unit buttons.
3. Read the operating region badge, ID / VOV / gm / ro cards, and the
   step-by-step calculation.
4. Adjust the transfer sweep (start/stop/step, fixed VDS) and output curves
   (add/remove VGS values, sweep range). Hover any chart for exact values.
5. Export curve data as CSV or a chart as PNG; snapshot results into the
   calculation history; try the preset examples.

## Deploying to GitHub Pages

This repository ships with a GitHub Actions workflow
(`.github/workflows/deploy.yml`) that builds and deploys the site
automatically. Vite is configured with `base: './'`, so the build works
under any repository path.

1. Push the project to a GitHub repository.
2. In the repository, go to **Settings → Pages** and set
   **Source** to **GitHub Actions**.
3. Push to the `main` branch (or run the workflow manually from the
   **Actions** tab). The site will be published at
   `https://<username>.github.io/<repository>/`.

To deploy manually instead: run `npm run build` and publish the contents of
`dist/` to any static host (or a `gh-pages` branch).

## Project Structure

```
├── .github/workflows/deploy.yml   # GitHub Pages deployment
├── public/favicon.svg
├── src/
│   ├── lib/
│   │   ├── mosfet.ts              # Square-law math core (pure, tested)
│   │   └── mosfet.test.ts         # Vitest unit tests
│   ├── App.tsx                    # Dashboard UI, charts, exports
│   ├── main.tsx
│   └── index.css                  # Tailwind entry
├── index.html
├── vite.config.ts                 # base './' for GitHub Pages
└── tailwind.config.js
```

## Limitations

- First-order long-channel model only: no subthreshold conduction,
  body effect, velocity saturation, mobility degradation, or temperature
  effects. Not a substitute for SPICE.
- λ is applied in saturation only (per the project specification).

## License

[MIT](LICENSE)
