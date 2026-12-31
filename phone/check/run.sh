#!/bin/bash
# Presses through the app in a simulator, on a Mac, and takes pictures: phone/check/run.sh <the .app> [which checks]. The iPhone app workflow runs
# it on several Macs, each with a few of them, because one after another they took half an hour. `outside` needs the calendar link that `calendar` makes.
# It opens a made-up trip (server/src/sample.ts) at the site's real address, which is sent to this Mac in /etc/hosts. So don't run it on a Mac you use.
set -euo pipefail
APP="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
shift
FLOWS=("$@")
[ $# -gt 0 ] || FLOWS=(links files calendar outside print sharing notify notified no-signal)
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
# A key like Apple's, so the server offers notifications to the app. It's nobody's, and Apple's address is this Mac as well, so nothing is sent there.
openssl ecparam -name prime256v1 -genkey -noout | openssl pkcs8 -topk8 -nocrypt -out apple.p8
grep -q api.push.apple.com /etc/hosts || echo "127.0.0.1 api.push.apple.com api.sandbox.push.apple.com" | sudo tee -a /etc/hosts > /dev/null
grep -q "$SITE" /etc/hosts || echo "127.0.0.1 $SITE" | sudo tee -a /etc/hosts > /dev/null

cd "$ROOT"
export DATABASE_PATH="$WORK/trips.db" NODE_NO_WARNINGS=1
LINK=$(node server/src/sample.ts today | sed -n 's/^Robin: .*#\/\(p\/.*\)$/\1/p' | head -1)
INBOUND_DOMAIN=in.example.com RESEND_WEBHOOK_SECRET=whsec_none RESEND_READ_KEY=none APPLE_KEY="$(cat "$WORK/apple.p8")" APPLE_KEY_ID=NOBODYSKEY PORT=8787 WEB_URL="https://$SITE" node server/src/index.ts > "$OUT/server.log" 2>&1 &
SERVER=$!
node phone/check/site.mjs "$WORK" 8787 > "$OUT/site.log" 2>&1 &
FRONT=$!
trap 'kill $SERVER $FRONT 2>/dev/null || true' EXIT
for _ in $(seq 40); do curl -s --cacert "$WORK/ca.pem" "https://$SITE/health" | grep -q ok && break; sleep .5; done
TRIP=$(curl -s --cacert "$WORK/ca.pem" -H "Content-Type: application/json" -d "{\"token\":\"${LINK#p/}\"}" "https://$SITE/api/enter" | sed -E 's/.*"id":"([^"]+)".*/\1/')

PHONE=$(xcrun simctl list devices available -j | node -e 'const all = Object.values(JSON.parse(require("fs").readFileSync(0)).devices).flat(); console.log((all.find((d) => d.name === "iPhone 17") ?? all.find((d) => d.name.startsWith("iPhone"))).udid)')
at() { echo "== $(date +%T) $*"; }
at starting the simulator
xcrun simctl boot "$PHONE" 2>/dev/null || true
xcrun simctl bootstatus "$PHONE" -b > /dev/null
xcrun simctl keychain "$PHONE" add-root-cert "$WORK/ca.pem"
xcrun simctl install "$PHONE" "$APP"
at the app is on it

cd "$OUT"
# A Mac at GitHub can be busy for minutes after a simulator starts, and Maestro only waits two of them.
export MAESTRO_DRIVER_STARTUP_TIMEOUT=420000
# The links that iOS was asked to open lately, and by which app.
links() { xcrun simctl spawn "$PHONE" log show --last 10m --style compact --predicate 'process == "SpringBoard" AND eventMessage BEGINSWITH "Handling OpenURL"' 2>/dev/null | grep "SpringBoard\[" | cut -c1-300 || true; }
press() {
  at "$1"
  maestro --device "$PHONE" test --test-output-dir "$WORK/$1" -e LINK="$LINK" -e TRIP="$TRIP" "../$1.yaml" || {
    FAILED=1
    xcrun simctl io "$PHONE" screenshot "failed-$1.png"
    # What could be pressed there, by the names that Maestro knows them by.
    maestro --device "$PHONE" hierarchy 2>/dev/null | grep -oE '"(text|accessibilityText|resource-id)" : "[^"]+"' | sort -u | head -80 || true
    links
  }
  find "$WORK/$1" "$PWD" "$HOME/.maestro/tests" -name "[0-9][0-9]-*.png" -exec cp -n {} "$OUT/" \; 2>/dev/null || true
}
FAILED=
# One like the server sends.
echo "{\"aps\":{\"alert\":{\"title\":\"Your job: Get groceries\",\"body\":\"By tonight\"},\"sound\":\"default\"},\"body\":{\"url\":\"https://$SITE/#/t/$TRIP/packing\"}}" > "$WORK/one.json"
# The first link opens the trip, which the rest start from.
[ "${FLOWS[0]}" = links ] || press enter
# Each starts the app again, so one that gets stuck doesn't stop the rest.
for flow in "${FLOWS[@]}"; do
  case "$flow" in
    calendar)
      press calendar
      # A simulator does nothing with a calendar's address, whoever opens it. So this is as far as it can be followed here.
      links | grep "from Wanderment.*webcal://$SITE/api/calendar/" || { echo "The calendar's address wasn't given to iOS"; FAILED=1; } ;;
    notify)
      press notify
      # Why there was no address, when there wasn't. A simulator often can't get one, and then this is all there is to go by.
      echo "What iOS said about an address for notifications:"
      xcrun simctl spawn "$PHONE" log show --last 4m --style compact --predicate 'process == "apsd" OR (process == "Wanderment" AND subsystem CONTAINS "UserNotifications") OR eventMessage CONTAINS "aps-environment"' 2>/dev/null | grep -iE "token|regist|environment|error|fail|connect" | cut -c1-260 | tail -40 || true ;;
    notified)
      # Again and again, because a banner is only there for a few seconds and Maestro can take longer than that to look.
      while sleep 8; do xcrun simctl push "$PHONE" com.fdsimms.wanderment "$WORK/one.json" > /dev/null 2>&1 || true; done &
      SENDING=$!
      press notified
      kill $SENDING ;;
    no-signal)
      # No signal from here on, and in dark mode. So it's always the last.
      xcrun simctl ui "$PHONE" appearance dark
      kill $FRONT && wait $FRONT 2>/dev/null || true
      press no-signal ;;
    *) press "$flow" ;;
  esac
done
at done
exit ${FAILED:-0}
