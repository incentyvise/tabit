#!/usr/bin/env bash
# Signs in <email> (default alex@example.test), finishes their profile, and adds
# a "Goa trip" tab (placeholder Mei, 14 expenses) and a "Flat" tab (Sam, 1 expense).
# Prints the tab ids. The browser still needs its own sign-in (see SKILL.md).
set -euo pipefail
source "$(dirname "$0")/env.sh"
email="${1:-alex@example.test}"
base="http://localhost:$PWA_PORT"
jar="$STATE/seed.cookies"
post() { curl -sf -b "$jar" -c "$jar" -H 'content-type: application/json' -H "origin: $base" "$base$1" -d "$2"; }
rpc() { post "/rpc/$1" "{\"json\":$2}" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s).json;console.log(j[process.argv[1]]??"")})' "$3"; }

post /api/auth/email-otp/send-verification-otp "{\"email\":\"$email\",\"type\":\"sign-in\"}" >/dev/null
post /api/auth/sign-in/email-otp "{\"email\":\"$email\",\"otp\":\"$("$(dirname "$0")/otp.sh" "$email")\"}" >/dev/null
psql_tabit -qc "update \"user\" set name='Alex', username=coalesce(username, split_part('$email','@',1)),
  \"defaultCurrency\"='EUR', timezone='Europe/Berlin' where email='$email'"

goa=$(rpc tabs/create '{"name":"Goa trip","currency":"EUR"}' tabId)
flat=$(rpc tabs/create '{"name":"Flat","currency":"EUR"}' tabId)
rpc tabs/createPlaceholder "{\"tabId\":\"$goa\",\"body\":{\"displayName\":\"Mei\"}}" participantId >/dev/null
rpc tabs/createPlaceholder "{\"tabId\":\"$flat\",\"body\":{\"displayName\":\"Sam\"}}" participantId >/dev/null
i=0
for d in Taxi Breakfast "Beach shack" "Scooter rent" Groceries Ferry Lunch Museum Coffee Market Snacks Fuel Drinks Water; do
  date=$(node -e "const d=new Date();d.setDate(d.getDate()-1-$i);d.setHours(12,0,0,0);console.log(d.toISOString())")
  rpc expenses/create "{\"tabId\":\"$goa\",\"body\":{\"amount\":$((10 + i * 3)),\"description\":\"$d\",\"expenseDate\":\"$date\",\"splitType\":\"equal\"}}" expenseId >/dev/null
  i=$((i + 1))
done
rpc expenses/create "{\"tabId\":\"$flat\",\"body\":{\"amount\":40,\"description\":\"Internet\",\"splitType\":\"equal\"}}" expenseId >/dev/null
echo "goa=$goa flat=$flat"
