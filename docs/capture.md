# Capture images and animations

`demo capture` draws the demo app with no window and writes PNG files. It opens no
window and reads nothing from the desktop, so it is safe to run during other work.

## Draw the scenes

Set up the graphics libraries first: see [ui-setup.md](ui-setup.md). The script
also needs `ffmpeg` with WebP support.

```sh
./scripts/capture.sh                # every scene
./scripts/capture.sh palette tour   # two scenes
```

The files go to `target/capture`, which the script empties first. A picture is
`SCENE.png`, 2160 by 1400 pixels. An animation is `SCENE.webp`, 1080 pixels wide,
and its frames are in `SCENE/`. Attach the files to a pull request:

```sh
gh pr create --attach './target/capture/tour.webp#What the animation shows'
```

To write only PNG files, run the program:

```sh
blood run demo.main -- capture --out target/capture --scale 1 palette
```

## Add a scene

Add an entry to `SCENES` in `apps/demo/capture.blood`. The steps run in order,
with `;` between them:

| Step | Effect |
| --- | --- |
| `key:down app-k` | Presses keys. `app-` is Ctrl+Shift on Linux and Cmd on macOS |
| `type:text` | Types text, one character at a time |
| `click:X,Y`, `move:X,Y` | Clicks at, or moves the pointer to, a point |
| `scroll:X,Y,DY` | Turns the wheel at a point |
| `resize:W,H` | Changes the size of the window |
| `wait:MS` | Lets app time pass |
| `shot`, `shot:NAME` | Writes `SCENE.png` or `SCENE-NAME.png` |
| `film:on`, `film:off` | Starts or stops writing every frame |

A scene with `agent: true` has a staged agent in the Chat Space. It plays the events
of the engine by frame number and starts no process.

Points and sizes are in points from the top left. The names come from the capture
build of the Rust app; `film` is new. Prefer keys to points, because a key still
works when the layout changes.

## Same steps, same frames

The app's clock counts frames: each frame adds 1/30 second. Nothing reads the time
of day, so the speed of the machine has no effect. Two runs on one machine give
the same bytes, and the workflow compares two runs. Another machine can give
different pixels, because its fonts and its graphics driver are different.

## In GitHub Actions

`.github/workflows/capture.yml` runs the script for pull requests that change the
interface. It uses Mesa's software Vulkan driver, lavapipe. The images are in the
artifact `demo` of the run:

```sh
gh run download RUN_ID --name demo --dir target/ci
```

## How it works

`shell.capture` uses only public functions of Blood's `ui`:

1. `Window.open` with `SurfaceMode.Headless` makes a surface on the GPU.
2. `Scene.input_with` sends each key, point and clock tick to the app.
3. `Scene.step_host_with` and `Window.present_offscreen` draw a frame.
4. `Window.screenshot` writes it.

`--headless-render FILE --frames N`, which each `ui` program accepts, also writes
an image. The host sends its own keys first and writes only the last frame, so
use it only to test an installation.

## Limits

- The capture has no clipboard and does not draw the pointer.
- There is no step for the right button, a drag or a dropped file. The capture
  build of the Rust app has them.
- Loading from files or the network takes real time, so a scene must use data that
  is ready at the start.
