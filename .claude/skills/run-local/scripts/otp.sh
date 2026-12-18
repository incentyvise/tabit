#!/usr/bin/env bash
# Prints the latest sign-in code for an email (not logged at LOG_LEVEL=info).
set -euo pipefail
source "$(dirname "$0")/env.sh"
email="${1:?usage: otp.sh <email>}"
psql_tabit -Atc "select split_part(value, ':', 1) from verification
  where identifier = 'sign-in-otp-$email' order by \"createdAt\" desc limit 1"
