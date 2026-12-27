#!/usr/bin/env bash
# Builds a signed release APK into dist/skulpt.apk.
# Used locally (bun run build:apk) and by .github/workflows/release-apk.yml.
#
# The upload key comes from ~/.skulpt-release/signing.env, unless the
# ORG_GRADLE_PROJECT_SKULPT_UPLOAD_* variables are already set (as in CI).
set -euo pipefail

cd "$(dirname "$0")/.."

SIGNING_ENV="${SKULPT_SIGNING_ENV:-$HOME/.skulpt-release/signing.env}"
if [ -z "${ORG_GRADLE_PROJECT_SKULPT_UPLOAD_STORE_FILE:-}" ]; then
    if [ ! -f "$SIGNING_ENV" ]; then
        echo "No upload key: $SIGNING_ENV is missing. See README, 'Build a release APK'." >&2
        exit 1
    fi
    # shellcheck source=/dev/null
    source "$SIGNING_ENV"
fi

# A fresh clone (as in CI) only has the exercise images encrypted.
if [ ! -d assets/exercises ]; then
    bash scripts/exercise-images.sh unpack
fi

# Release identity. Variables already set win over .env.local, which stays on development.
latest_tag="$(git describe --tags --abbrev=0 --match 'v*' 2>/dev/null || true)"
export APP_VARIANT=production
export APP_NAME="Skulpt Body"
export APP_BUNDLE_IDENTIFIER=app.skulpt.body
export APP_VERSION="${APP_VERSION:-${latest_tag#v}}"
export APP_VERSION="${APP_VERSION:-1.0}"
# Commit count: always goes up, so each APK installs over the previous one.
export APP_BUILD_NUMBER="$(git rev-list --count HEAD)"
export SENTRY_DISABLE_AUTO_UPLOAD=true
export EXPO_NO_TELEMETRY=1
# Ignore .env.local: a key added there for development must never end up in a release APK.
export EXPO_NO_DOTENV=1

echo "Building Skulpt Body $APP_VERSION (versionCode $APP_BUILD_NUMBER, $APP_BUNDLE_IDENTIFIER)"

bunx expo prebuild -p android --clean --no-install
# Sized for an 8 GB Mac: one Gradle JVM capped at 2 GB, Kotlin compiled inside it (no second
# daemon), 2 workers with at most 2 C++ compiles each (see scripts/gradle/limit-native-jobs.gradle),
# and no release lint pass (heavy, and not needed for the APK).
# CI has more memory and raises GRADLE_MAX_WORKERS and NATIVE_COMPILE_JOBS.
(cd android && ./gradlew assembleRelease \
    -I ../scripts/gradle/limit-native-jobs.gradle \
    -PreactNativeArchitectures=arm64-v8a \
    -Dorg.gradle.jvmargs="-Xmx2g -XX:MaxMetaspaceSize=512m" \
    -Pkotlin.compiler.execution.strategy=in-process \
    --max-workers="${GRADLE_MAX_WORKERS:-2}" \
    -x lintVitalAnalyzeRelease -x lintVitalReportRelease -x lintVitalRelease)

mkdir -p dist
cp android/app/build/outputs/apk/release/app-release.apk dist/skulpt.apk
echo "APK ready: dist/skulpt.apk"

# Put android/ back to the development app so `bun run android` works as before.
if [ "${CI:-}" != "true" ]; then
    echo "Restoring android/ for development builds..."
    env -u APP_VARIANT -u EXPO_NO_DOTENV -u APP_NAME -u APP_BUNDLE_IDENTIFIER -u APP_VERSION -u APP_BUILD_NUMBER \
        bunx expo prebuild -p android --clean --no-install
fi
