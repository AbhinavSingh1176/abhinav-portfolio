# abhinav-portfolio

Hand-built portfolio. No frameworks — HTML, CSS, JS. Live at
<https://abhinavsingh1176.github.io/abhinav-portfolio/>.

## Editing

Open `/admin.html` on the live site (token setup explained there), or edit
`index.html` directly — the comment at the top of that file lists the usual
edit points. `Abhinav_Singh_Resume.pdf` is the resume every link points to;
replace that file to update it.

## 3D models

Any figure image can open as a 3D model you can rotate. Add the model path
(and optionally the starting camera view) to the `<img>`:

```html
<img src="images/projects/openttv/ttv-v0.jpg" alt="…"
     data-model="models/openttv-ttv-v0.glb" data-orbit="125deg 60deg auto">
```

On the home page the first image of a case gets a "3D model" button, and the
lightbox gets a 3D/Image toggle for every image that has a model. Project
pages use the inline `.model-stage` block (see `openttv.html`). The viewer,
[model-viewer](https://modelviewer.dev) 4.4.0, is vendored in `vendor/` and
loaded only when someone asks for 3D. The admin page keeps these attributes
when it edits a card.

To add a model from CAD, export STEP and convert it with the dev tools in
`tools/` (Node 18+; Playwright with Chromium for the stills):

```sh
cd tools && npm install
node step2glb.mjs part.step ../models/part.glb --material aluminum
node render-poster.mjs models/part.glb images/projects/<project>/part.jpg --orbit "125deg 60deg auto"
```

- `--material`: copper, aluminum, steel, alsi10mg-printed or plastic.
- `--up z` if the CAD is Z-up. Coarser `--deflection` (mm) and `--angular`
  (radians) give smaller files; keep each GLB under about 1.5 MB.
- Use the same `--orbit` for the still and `data-orbit`, so the switch from
  image to 3D starts from the same view.

Only post models you have the right to publish (team CAD needs the team's OK).

## Regenerating the link-preview image

`og-image.png` (the card shown when the site is shared on LinkedIn, Slack,
iMessage, etc.) is a 1200×630 screenshot of `og-card.html`. After a headline
change, update `og-card.html` and re-render from the repo folder:

```powershell
& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --headless --disable-gpu --screenshot="og-image.png" --window-size=1200,630 --virtual-time-budget=8000 --hide-scrollbars "og-card.html"
```

Check the result: some Chromium builds subtract window chrome from
`--window-size`, which crops the bottom of the card. If that happens, render
with Playwright at an exact 1200×630 viewport instead. Then commit the PNG.
