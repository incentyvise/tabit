#!/usr/bin/env bash
# Signs in to a fresh install with the code printed in its log.
set -euo pipefail
url=http://localhost:3001
email=alex@example.com

post() {
  curl -fsS -b cookies.txt -c cookies.txt -H "Origin: $url" -H 'Content-Type: application/json' "$url$1" -d "$2"
}

curl -fsS "$url/health"
curl -fsS "$url/" | grep -q '<div id="root"'
curl -fsS "$url/admin/" | grep -q '<div id="root"'

touch cookies.txt
post /api/auth/email-otp/send-verification-otp "{\"email\":\"$email\",\"type\":\"sign-in\"}"
code=""
for _ in $(seq 10); do
  code=$(docker compose logs --no-log-prefix api | sed -n 's/.*sign-in code for .*: \([0-9]*\)$/\1/p' | tail -1)
  [ -n "$code" ] && break
  sleep 1
done
[ -n "$code" ] || { echo "No sign-in code in the log"; exit 1; }
post /api/auth/sign-in/email-otp "{\"email\":\"$email\",\"otp\":\"$code\"}" > /dev/null
curl -fsS -b cookies.txt "$url/api/auth/get-session" | grep -q "$email"
echo "Signed in"
