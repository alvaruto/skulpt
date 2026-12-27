#!/usr/bin/env bash
# The RepDB exercise images (assets/exercises/) may be used in the app but not redistributed as a
# dataset (see THIRD_PARTY_NOTICES.md), so git only holds them encrypted:
# assets/exercises.tar.gz.enc. CI unpacks them to build the release APK.
#
#   bash scripts/exercise-images.sh pack     # after the images change; then commit the .enc file
#   bash scripts/exercise-images.sh unpack   # fills assets/exercises/ from the .enc file
#
# The passphrase is SKULPT_IMAGES_PASSPHRASE: from the environment (the CI secret of that name),
# or else from ~/.skulpt-release/signing.env.
set -euo pipefail

cd "$(dirname "$0")/.."

ARCHIVE=assets/exercises.tar.gz.enc
SIGNING_ENV="${SKULPT_SIGNING_ENV:-$HOME/.skulpt-release/signing.env}"

if [ -z "${SKULPT_IMAGES_PASSPHRASE:-}" ] && [ -f "$SIGNING_ENV" ]; then
    # shellcheck source=/dev/null
    source "$SIGNING_ENV"
fi
if [ -z "${SKULPT_IMAGES_PASSPHRASE:-}" ]; then
    echo "SKULPT_IMAGES_PASSPHRASE is not set (see README, 'Build a release APK')." >&2
    exit 1
fi
export SKULPT_IMAGES_PASSPHRASE

cipher=(-aes-256-cbc -pbkdf2 -iter 200000 -md sha256 -pass env:SKULPT_IMAGES_PASSPHRASE)

case "${1:-}" in
    pack)
        # COPYFILE_DISABLE and --no-xattrs keep macOS metadata out of the archive.
        COPYFILE_DISABLE=1 tar --no-xattrs -C assets -czf - exercises \
            | openssl enc -salt "${cipher[@]}" -out "$ARCHIVE"
        echo "Wrote $ARCHIVE ($(ls assets/exercises | wc -l | tr -d ' ') images). Commit it."
        ;;
    unpack)
        rm -rf assets/exercises
        openssl enc -d "${cipher[@]}" -in "$ARCHIVE" | tar -C assets -xzf -
        echo "Unpacked $(ls assets/exercises | wc -l | tr -d ' ') images into assets/exercises/."
        ;;
    *)
        echo "Usage: $0 pack|unpack" >&2
        exit 1
        ;;
esac
