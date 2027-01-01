#!/bin/bash
# Presses through the app in a simulator, on a Mac, and takes pictures: phone/check/run.sh <the .app> [which checks]. The iPhone app workflow runs
# it on two Macs, each with half of them, because one after another they took half an hour. `outside` needs the calendar link that `calendar` makes.
# It opens a made-up trip (server/src/sample.ts) at the site's real address, which is sent to this Mac in /etc/hosts. So don't run it on a Mac you use.
set -euo pipefail
APP="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
shift
FLOWS=("$@")
[ $# -gt 0 ] || FLOWS=(links files shared calendar outside print sharing notify notified no-signal)
cd "$(dirname "$0")"
SITE=wanderment.frankiesimms.com
CHECKS="$PWD" ROOT="$PWD/../.." OUT="$PWD/out" WORK="$(mktemp -d)"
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
load() { sysctl -n vm.loadavg | tr -d '{}' | awk '{ print int($1) }'; }
at() { echo "== $(date +%T) $* (load $(load))"; }
at starting the simulator
xcrun simctl boot "$PHONE" 2>/dev/null || true
xcrun simctl bootstatus "$PHONE" -b > /dev/null
xcrun simctl keychain "$PHONE" add-root-cert "$WORK/ca.pem"
xcrun simctl install "$PHONE" "$APP"
at the app is on it
# A Mac at GitHub has more to do than it can manage for minutes after a simulator starts, and until then Maestro itself gives up halfway through a check.
for _ in $(seq 36); do [ "$(load)" -lt 60 ] && break; sleep 10; done
at what keeps this Mac busy
top -l 2 -n 14 -o cpu -stats command,cpu,mem | tail -15 || true

export MAESTRO_DRIVER_STARTUP_TIMEOUT=420000
# The links that iOS was asked to open lately, and by which app.
links() { xcrun simctl spawn "$PHONE" log show --last 25m --style compact --predicate 'process == "SpringBoard" AND eventMessage BEGINSWITH "Handling OpenURL"' 2>/dev/null | grep "SpringBoard\[" | cut -c1-300 || true; }
FAILED=
# maestro_on <where its files go> <checks...>. All in one go, because Maestro takes minutes to start. One that fails doesn't stop the rest: each starts the app again.
maestro_on() {
  local to="$1" files=() flow; shift
  mkdir -p "$to"
  printf 'executionOrder:\n  continueOnFailure: true\n  flowsOrder:\n' > "$to/order.yaml"
  for flow in "$@"; do files+=("$CHECKS/$flow.yaml"); echo "    - $flow" >> "$to/order.yaml"; done
  maestro --device "$PHONE" test --config "$to/order.yaml" --test-output-dir "$to" --format junit --output "$to/report.xml" -e LINK="$LINK" -e TRIP="$TRIP" "${files[@]}"
}
passed() { grep "<testcase" "$1/report.xml" 2>/dev/null | grep "name=\"$2\"" | grep -q 'status="SUCCESS"'; }
# One that fails is tried once more, because these Macs make Maestro fail at things like starting the app. Failing twice is failing.
press() {
  local flow first again; first="$(mktemp -d "$WORK/tries.XXXXXX")"
  at "$*"
  maestro_on "$first" "$@" || true
  for flow in "$@"; do
    passed "$first" "$flow" && continue
    again="$(mktemp -d "$WORK/tries.XXXXXX")"
    if [ "$flow" = notified ]; then rm -f "$WORK/quiet"; else touch "$WORK/quiet"; fi
    at "$flow once more"
    maestro_on "$again" "$flow" || true
    passed "$again" "$flow" && continue
    at "$flow FAILED twice"
    FAILED=1
    xcrun simctl io "$PHONE" screenshot "$OUT/failed-$flow-after.png" || true
    # What it saw when it failed, and what could be pressed there, by the names that Maestro knows them by.
    find "$again" -path "*/screenshots/*.png" -exec cp {} "$OUT/failed-$flow.png" \; || true
    find "$again" -path "*/screen-hierarchy/*.json" -exec cat {} + 2>/dev/null | grep -oE '"(text|accessibilityText|resource-id)" ?: ?"[^"]+"' | sort -u | head -80 || true
    links
  done
  find "$WORK" -name "[0-9][0-9]-*.png" -exec cp {} "$OUT/" \; 2>/dev/null || true
}
has() { [[ " ${FLOWS[*]} " == *" $1 "* ]]; }

if has notified; then
  # One like the server sends, once iOS lets them through. Again and again, because a banner is only there for a few seconds and Maestro can take longer than that to look.
  # None while another check is tried again ("quiet"): a banner covers the buttons at the top, such as the one that saves a contact.
  echo "{\"aps\":{\"alert\":{\"title\":\"Your job: Get groceries\",\"body\":\"By tonight\"},\"sound\":\"default\"},\"body\":{\"url\":\"https://$SITE/#/t/$TRIP/packing\"}}" > "$WORK/one.json"
  { until find "$WORK" -name "17-*.png" | grep -q .; do sleep 2; done; while sleep 8; do [ -e "$WORK/quiet" ] || xcrun simctl push "$PHONE" com.fdsimms.wanderment "$WORK/one.json" > /dev/null 2>&1 || true; done; } &
  SENDING=$!
fi
# The first link opens the trip, which the rest start from. links does that too.
FIRST=(); has links || FIRST=(enter)
for flow in "${FLOWS[@]}"; do [ "$flow" = no-signal ] || FIRST+=("$flow"); done
press "${FIRST[@]}"
if has notified; then kill $SENDING; fi
# A simulator does nothing with a calendar's address, whoever opens it. So this is as far as it can be followed here.
if has calendar && ! links | grep "from Wanderment.*webcal://$SITE/api/calendar/"; then echo "The calendar's address wasn't given to iOS"; FAILED=1; fi
if has no-signal; then
  # No signal from here on, and in dark mode. So it's always the last.
  xcrun simctl ui "$PHONE" appearance dark
  kill $FRONT && wait $FRONT 2>/dev/null || true
  press no-signal
fi
at done
exit ${FAILED:-0}
