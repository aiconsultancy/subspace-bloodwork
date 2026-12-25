# Set up the graphical interface on Linux

The interface uses Blood's `ui` package. On Linux, `ui` draws with
wgpu-native v29 on Vulkan and compiles C sources against the desktop headers.
macOS needs only the Xcode Command Line Tools; see [macos.md](macos.md).

You do not need root access if the packages in [Requirements](#requirements)
are installed.

## Install

```sh
./scripts/setup-ui.sh
export BLOOD_CC="$HOME/.local/opt/wgpu-native-v29.0.1.1/bin/clang"
```

The script does three things:

1. It downloads wgpu-native v29.0.1.1 from the
   [gfx-rs release](https://github.com/gfx-rs/wgpu-native/releases/tag/v29.0.1.1).
2. It compares the archive with the SHA-256 digest that GitHub publishes for
   the release asset. The script stops if the digests are different.
3. It writes a Clang wrapper to `bin/clang` in the same directory.

Set `SUBSPACE_UI_PREFIX` to use a different directory. Set `CLANG` to use a
different compiler.

Set `BLOOD_CC` for each `blood check`, `test`, `build` and `run` command
that uses `ui`. No loader variable is necessary: the wrapper writes the
library directory to the executable's run path.

## Requirements

- Clang 19 or newer, `curl`, `unzip` and `sha256sum`
- a Vulkan driver
- development packages for Wayland, XCB, XCB RandR, xkbcommon, FreeType,
  HarfBuzz and Fontconfig

## Check the installation

Every `ui` program accepts `--headless-render FILE --frames N`. The program
draws N frames on the GPU, writes the last frame to a PNG file and stops. It
does not open a window.

```sh
blood build demo.main -o target/demo
./target/demo --headless-render target/demo.png --frames 30
```

The exit status is 0 and the output shows more than zero quads and text runs.
Use [`scripts/capture.sh`](capture.md) to draw pictures and animations of the demo.
`./target/demo --help` lists the options that choose the Space, the theme and an
open overlay.

The Linux host of `ui` first sends its own input to a headless program: Tab,
Space, Right, Down and the letter a. The image shows the effect of these keys.

![Blood's smoke example, drawn headless with this setup](images/ui-setup-smoke.png)

*Blood's `ui.smoke` example, drawn headless with this setup. The three empty
boxes are `ui` symbols that have no glyph on Linux.*

## Why the wrapper is necessary

Three limits in Blood 0.0.23 prevent a normal build on a computer that has the
desktop headers. The wrapper works within each limit. It does not remove a
compiler check.

| Limit | What the wrapper does |
| --- | --- |
| `ui` looks for wgpu-native only in `/usr/local`. | It adds `include`, `lib` and the run path. |
| Blood lets a fetched package read headers only from the system directories and from the compiler's own prefix. | It is in `<prefix>/bin`, so `<prefix>/include` is the compiler's prefix. A wrapper in a different directory fails with `is outside package root`. |
| Blood compiles fetched packages with `-fno-gnu-inline-asm`, but `ui` names its libraries with inline assembly ([anomalyco/blood#229](https://github.com/anomalyco/blood/issues/229)). | It compiles the `ui` Linux sources with `-U__ELF__`, which selects the branch in `ui_linux.h` that has no assembly. It then gives the same libraries to the linker. |

Delete the `-U__ELF__` branch when Blood closes issue 229 and this repository
uses that release.

## Without the graphics libraries

The FakeShell tests do not draw, so they do not need wgpu-native. On a
computer that has none of the desktop headers, such as a minimal CI runner,
`blood test` works without `BLOOD_CC`. On a computer that has the headers but
not the wrapper, `blood test` fails with `GNU-style inline assembly is
disabled`.

## Linux limits in `ui`

These limits come from Blood 0.0.23:

- There is no screen reader support, because AT-SPI is off.
- There is no input method under Wayland.
- There is no horizontal scrolling.
- `View.system_symbol` and file icons draw an empty box. This project draws
  its icons as canvas strokes.
