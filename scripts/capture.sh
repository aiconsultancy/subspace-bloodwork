#!/bin/sh
# Draw the scenes of the demo app into target/capture: a PNG file for each picture, and a WebP file
# for each animation. Give scene names to draw only those. See docs/capture.md.
set -eu
cd "$(dirname "$0")/.."

rm -rf target/capture
blood build demo.main -o target/demo
./target/demo capture --out target/capture "$@"

for frames in target/capture/*/; do
    [ -d "$frames" ] || continue
    # 30 is shell.FRAMES_PER_SECOND.
    ffmpeg -v error -y -framerate 30 -i "$frames%04d.png" -vf scale=1080:-2:flags=lanczos \
        -c:v libwebp_anim -quality 90 -loop 0 "${frames%/}.webp"
done
