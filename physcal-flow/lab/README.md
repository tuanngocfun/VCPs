# PhysCal simulation lab

**[Open the live simulation lab](https://illustrious-respect-production-8d004de3.up.railway.app/)**

Use **Dice** to watch a rigid body move under a cup. Switch to **Pen rig** to see how a card changes a camera’s view of a stylus. Both scenes run locally in a WebGL 2 browser. No phone app, GPU server, account or dataset is required.

**The dice forecast has no demonstrated advantage over equal odds.** See the [benchmark and raw counts](BENCHMARK.md) and [handwriting audit](../docs/DEC31_AUDIT.md) before drawing conclusions about physical recordings.

## Try the lab

1. Choose **Circular**, **Side to side** or **Gentle**. Press play or scrub the timeline. Drag either view to orbit and scroll to zoom. The opaque view and X-ray view show the same roll. The trail follows the die in table coordinates.
2. Use **New shake** to choose another seed. A worker computes 128 additional runs with small starting errors. The visible roll is held out of the bars. An unsettled trial stays in the denominator, so the six percentages can total less than 100%.
3. Choose **Reveal roll** to see the top face after five simulated seconds. **Export run** saves the frames, impact events, parameters and all 128 outcomes to JSON. Keep the file to preserve the actual run. Recomputing a seed in a different JavaScript engine can give different faces.
4. Optionally choose **Add video** and select your own short recording. Adjust **Video start** in seconds to align the two views by hand. Teal shows the decoded audio envelope when available. Purple ticks mark abrupt changes in volume. Orange ticks always come from the simulated roll. The clip cannot control the cup path or predict the hidden face.
5. In **Pen rig**, choose **Camera A**, remove and replace the card, then switch to **Writer**. The readouts use line segments from the camera to the tip and band centres. The stylus follows a generated path. A hand, lens distortion and handwriting recognition are outside this demonstration.

The server only serves static resources and a health check. Recordings stay in the browser. The JSON export excludes video, audio, file names and recording metadata. Audio decoding is limited to browser-supported clips up to 64 MiB and 90 seconds. When decoding fails the graph shows simulated speed. Onset detection uses 5 ms peaks, a 10% clip-peak floor, a threefold increase over recent levels and 30 ms minimum separation. Speech, noise and cup taps can all trigger it.

## Physical assumptions

The sharp collision box represents a 16 mm, 5 g die. The renderer rounds its edges visually. The inverted cup has a 45 mm inner radius, 82 mm height and 24 planar side contacts. Its horizontal path is prescribed. Gravity is 9.81 m/s², friction 0.34 and restitution 0.36. Each drive tick at 240 Hz can use up to 24 collision substeps. The display samples at 60 Hz. The final second illustrates a lift after physics stops. Impact ticks combine nearby impulse peaks. They are independent of the audio.

The face requires 0.2 seconds at low speed near the table and an upward face normal with vertical component above 0.99. Other runs are unresolved. Model coefficients and the distribution of starting errors have no physical calibration. See [physics.js](src/physics.js) for exact thresholds.

## Run and test

Use Node 24 and npm from this directory.

```sh
npm ci --include=dev
npm run build
npm test
npm start
```

Open [localhost on port 3000](http://localhost:3000). Set `PORT` to change the port. For hot reload, use `npm run dev`. Build before testing the production server. The [benchmark](BENCHMARK.md) runs separately.

Browser tests use Playwright Core and a synthetic WebM fixture. Install PyAV with libvpx and libopus support and NumPy into a Python environment. Set `PYTHON` to its executable. With a compatible Chromium installed, point `CHROME_BIN` at its executable, or use the default Playwright Chromium installation.

```sh
npm run e2e
```

The suite starts a temporary production server, tests desktop and narrow layouts, playback, export, worker replacement, local clip handling, the waveform, and pen occlusion. It prints the directory containing screenshots. All third-party fonts and browser libraries are bundled locally. Their [licenses](public/licenses.txt) ship with the app.

## Deploy on Railway

1. At [Railway New](https://railway.com/new), choose the GitHub repository `tuanngocfun/VCPs` and branch `projects`.
2. Set the service **Root Directory** to `/physcal-flow/lab`. Leave the deprecated **Railway Config File** field unset. In the service settings, set the HTTP health check to `/healthz` with a 60-second timeout and the restart policy to **On Failure** with three retries. See [Railway’s monorepo guide](https://docs.railway.com/deployments/monorepo).
3. Use the included [Dockerfile](Dockerfile) with no start override. The build stage installs the locked packages. The runtime stage uses a non-root user with only the built site, package metadata and Node server. It listens on `0.0.0.0:$PORT` and returns HTTP 200 at `/healthz`. No secrets, volumes or database are needed.
4. Generate a domain under Networking. Check `/healthz` for `ok`, then open the root, wait for 128 trials and switch to the pen view.

To exercise the image locally with Docker, run `docker build -t physcal-lab .` then `docker run --rm -e PORT=8080 -p 8080:8080 physcal-lab`.
