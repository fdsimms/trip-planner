#!/bin/sh
# The build for TestFlight, made on this Mac (eas build --local). The .ipa goes to the folder the owner's other apps use, named
# <date>_<time>_wanderment.ipa, so the newest build sorts last. Set IOS_BUILDS_DIR to use a folder other than ~/Builds.
# Extra arguments go to eas (e.g. --clear-cache). `npm run build:ios` at the top of the repository runs this too, which is where the owner's easios
# looks for it, by this file's name.
set -e
cd "$(dirname "$0")/.."
# eas reads app.json here first, and the plugins in it need what's in node_modules. Only when package-lock.json has changed since.
[ node_modules/.package-lock.json -nt package-lock.json ] || npm ci
# eas runs this too, but drops what it prints when it fails ("config --json exited with non-zero code: 1"), so run it here first to see why.
EXPO_NO_DOTENV=1 node_modules/.bin/expo config --json >/dev/null
DIR="${IOS_BUILDS_DIR:-$HOME/Builds}"
mkdir -p "$DIR"
OUT="$DIR/$(date +%Y-%m-%d_%H%M)_wanderment.ipa"
# Pinned, because eas-cli needs the eas-cli-local-build-plugin of the same version, which can reach npm later.
npx eas-cli@28.5.0 build --platform ios --profile production --local --output "$OUT" "$@"
echo "Build saved to $OUT"
echo "To send it to TestFlight, in phone/: npx eas-cli@latest submit --platform ios --path \"$OUT\""
