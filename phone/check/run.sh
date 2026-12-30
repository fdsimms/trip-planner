#!/bin/bash
# Presses through the app in a simulator, on a Mac, and takes pictures: phone/check/run.sh <the .app>. The iPhone app workflow runs it.
# It opens a made-up trip (server/src/sample.ts) at the site's real address, which is sent to this Mac in /etc/hosts. So don't run it on a Mac you use.
set -euo pipefail
APP="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
cd "$(dirname "$0")"
SITE=wanderment.frankiesimms.com
ROOT="$PWD/../.." OUT="$PWD/out" WORK="$(mktemp -d)"
rm -rf "$OUT" && mkdir -p "$OUT"

# A certificate that only this simulator trusts.
cd "$WORK"
openssl req -x509 -newkey rsa:2048 -nodes -days 30 -keyout ca.key -out ca.pem -subj "/CN=Wanderment check" -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign" 2>/dev/null
openssl req -newkey rsa:2048 -nodes -keyout site.key -out site.csr -subj "/CN=$SITE" 2>/dev/null
printf "subjectAltName=DNS:%s\nextendedKeyUsage=serverAuth\nbasicConstraints=CA:FALSE\n" "$SITE" > ext
openssl x509 -req -in site.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 30 -extfile ext -out site.pem 2>/dev/null
grep -q "$SITE" /etc/hosts || echo "127.0.0.1 $SITE" | sudo tee -a /etc/hosts > /dev/null

cd "$ROOT"
export DATABASE_PATH="$WORK/trips.db" NODE_NO_WARNINGS=1
LINK=$(node server/src/sample.ts today | sed -n 's/^Robin: .*#\/\(p\/.*\)$/\1/p' | head -1)
INBOUND_DOMAIN=in.example.com RESEND_WEBHOOK_SECRET=whsec_none RESEND_READ_KEY=none PORT=8787 WEB_URL="https://$SITE" node server/src/index.ts > "$OUT/server.log" 2>&1 &
SERVER=$!
node phone/check/site.mjs "$WORK" 8787 > "$OUT/site.log" 2>&1 &
FRONT=$!
trap 'kill $SERVER $FRONT 2>/dev/null || true' EXIT
for _ in $(seq 40); do curl -s --cacert "$WORK/ca.pem" "https://$SITE/health" | grep -q ok && break; sleep .5; done
TRIP=$(curl -s --cacert "$WORK/ca.pem" -H "Content-Type: application/json" -d "{\"token\":\"${LINK#p/}\"}" "https://$SITE/api/enter" | sed -E 's/.*"id":"([^"]+)".*/\1/')

PHONE=$(xcrun simctl list devices available -j | node -e 'const all = Object.values(JSON.parse(require("fs").readFileSync(0)).devices).flat(); console.log((all.find((d) => d.name === "iPhone 17") ?? all.find((d) => d.name.startsWith("iPhone"))).udid)')
xcrun simctl boot "$PHONE" 2>/dev/null || true
xcrun simctl bootstatus "$PHONE" -b > /dev/null
xcrun simctl keychain "$PHONE" add-root-cert "$WORK/ca.pem"
xcrun simctl install "$PHONE" "$APP"

cd "$OUT"
# A Mac at GitHub can be busy for minutes after a simulator starts, and Maestro only waits two of them.
export MAESTRO_DRIVER_STARTUP_TIMEOUT=420000
press() {
  maestro --device "$PHONE" test --test-output-dir "$WORK/$1" -e LINK="$LINK" -e TRIP="$TRIP" "../$1.yaml" || {
    FAILED=1
    xcrun simctl io "$PHONE" screenshot "failed-$1.png"
    # What could be pressed there, by the names that Maestro knows them by.
    maestro --device "$PHONE" hierarchy 2>/dev/null | grep -oE '"(text|accessibilityText|resource-id)" : "[^"]+"' | sort -u | head -80 || true
    # And what iOS made of the links that were opened.
    xcrun simctl spawn "$PHONE" log show --last 12m --style compact --predicate 'eventMessage CONTAINS[c] "webcal" OR eventMessage CONTAINS[c] "app-bound" OR (process == "Wanderment" AND (eventMessage CONTAINS[c] "openURL" OR eventMessage CONTAINS[c] "decidePolicy" OR eventMessage CONTAINS[c] "policyAction"))' 2>/dev/null | cut -c1-400 | tail -60 || true
    if [ "$1" = calendar ]; then
      xcrun simctl listapps "$PHONE" | grep -c '"com.apple.mobilecal"' || true
      xcrun simctl openurl "$PHONE" "webcal://$SITE/api/calendar/none.ics" || true
      sleep 15; xcrun simctl io "$PHONE" screenshot "08-straight-from-ios.png"
      xcrun simctl launch "$PHONE" com.apple.mobilecal || true
      sleep 15; xcrun simctl io "$PHONE" screenshot "08-the-calendar-app.png"
    fi
  }
  find "$WORK/$1" "$PWD" "$HOME/.maestro/tests" -name "[0-9][0-9]-*.png" -exec cp -n {} "$OUT/" \; 2>/dev/null || true
}
FAILED=
# Each starts the app again, so one that gets stuck doesn't stop the rest.
for flow in links files calendar outside print sharing; do press "$flow"; done
# No signal from here on, and in dark mode.
xcrun simctl ui "$PHONE" appearance dark
kill $FRONT && wait $FRONT 2>/dev/null || true
press no-signal
exit ${FAILED:-0}
