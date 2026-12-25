#!/bin/sh
# Compares the declarations in native/secret_service.c with the headers of libsecret.
# It needs the development files of libsecret, and compiles nothing that is kept.
set -eu
cd "$(dirname "$0")/.."
flags=$(pkg-config --cflags libsecret-1)
# shellcheck disable=SC2086
${CC:-cc} -std=c11 -Wall -Wextra -fsyntax-only -DSUBSPACE_CHECK_HEADERS $flags native/secret_service.c
echo "ok: the declarations match libsecret $(pkg-config --modversion libsecret-1)"
