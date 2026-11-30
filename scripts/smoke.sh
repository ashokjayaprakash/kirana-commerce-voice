#!/usr/bin/env bash
# Happy-path smoke check for the typed counter flow.
# Usage: scripts/smoke.sh [BASE_URL]   (default http://localhost:3000)
# Prints PASS/FAIL/SKIP per step; exits 1 if any step FAILs.

BASE="${1:-http://localhost:3000}"
BASE="${BASE%/}"
FAILS=0
HTTP_CODE="000"
TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT

pass() { echo "PASS $1"; }
fail() { echo "FAIL $1: $2"; FAILS=$((FAILS + 1)); }
skip() { echo "SKIP $1: $2"; }

# post PATH JSON -> sets HTTP_CODE, body in $TMP
post() {
  HTTP_CODE=$(curl -s --max-time 30 -o "$TMP" -w '%{http_code}' -X POST \
    -H 'content-type: application/json' --data "$2" "$BASE$1") || HTTP_CODE="000"
}

# get PATH -> sets HTTP_CODE, body in $TMP
get() {
  HTTP_CODE=$(curl -s --max-time 30 -o "$TMP" -w '%{http_code}' "$BASE$1") || HTTP_CODE="000"
}

# check NAME PYTHON -> PYTHON runs with `d` = parsed JSON body and sets `err` to a reason on failure.
check() {
  local name="$1" code="$2" out rc
  if [ "$HTTP_CODE" != "200" ]; then
    fail "$name" "HTTP $HTTP_CODE"
    return
  fi
  out=$(python3 -c "import json, sys
d = json.load(open(sys.argv[1]))
err = None
$code
print(err or '')" "$TMP" 2>&1)
  rc=$?
  if [ $rc -ne 0 ]; then
    fail "$name" "$(printf '%s' "$out" | tail -n 1)"
  elif [ -n "$out" ]; then
    fail "$name" "$out"
  else
    pass "$name"
  fi
}

# 1. health
get /api/health
check "1 health" '
if d.get("ok") is not True or d.get("db") is not True:
    err = "ok=" + str(d.get('ok')) + " db=" + str(d.get('db'))
'

# 2. reset
post /api/counter/reset "{}"
check "2 reset" '
if d.get("ok") is not True:
    err = "ok is not true"
'

# 3. "rendu kilo ponni rice" -> Ponni line, total > 0
post /api/counter/text '{"text":"rendu kilo ponni rice"}'
check "3 add ponni rice" '
lines = d.get("bill", {}).get("lines", [])
if not any("ponni" in l["title"].lower() for l in lines):
    err = "no Ponni line in bill"
elif not d["bill"].get("total", 0) > 0:
    err = "total is not > 0"
'

# 4. "oru Aashirvaad atta" (out of stock -> substitute offered) then "seri" -> Pillsbury line
post /api/counter/text '{"text":"oru Aashirvaad atta"}'
post /api/counter/text '{"text":"seri"}'
check "4 accept Pillsbury substitute" '
lines = d.get("bill", {}).get("lines", [])
if not any("pillsbury" in l["title"].lower() for l in lines):
    err = "no Pillsbury line in bill"
'

# 5. "atta vendam" -> Pillsbury line removed
post /api/counter/text '{"text":"atta vendam"}'
check "5 remove atta" '
lines = d.get("bill", {}).get("lines", [])
if any("pillsbury" in l["title"].lower() for l in lines):
    err = "Pillsbury line still in bill"
'

# 6. "bill pannu" -> UPI QR data URL
post /api/counter/text '{"text":"bill pannu"}'
check "6 bill shows UPI QR" '
qr = (d.get("upi") or {}).get("qrDataUrl") or ""
if not qr.startswith("data:image"):
    err = "upi.qrDataUrl missing or not data:image"
'

# 7. pay -> bill paid
post /api/counter/pay "{}"
check "7 pay" '
if d.get("bill", {}).get("status") != "paid":
    err = "bill status is " + str(d.get('bill', {}).get('status'))
'

# 8. unknown text -> "Puriyala"
post /api/counter/text '{"text":"asdf qwer"}'
check "8 unknown text reply" '
if "Puriyala" not in str(d.get("reply", "")):
    err = "reply is " + repr(d.get('reply'))
'

# 9. pages load
for p in /counter /merchant /distributor/sri-balaji; do
  get "$p"
  if [ "$HTTP_CODE" = "200" ]; then pass "9 GET $p"; else fail "9 GET $p" "HTTP $HTTP_CODE"; fi
done

# 10. optional restock endpoint (SKIP on 404)
post /api/merchant/restock "{}"
if [ "$HTTP_CODE" = "404" ]; then
  skip "10 POST /api/merchant/restock" "endpoint not found (404)"
else
  check "10 POST /api/merchant/restock" '
if not d.get("runId"):
    err = "no runId in response"
'
fi

if [ "$FAILS" -gt 0 ]; then
  echo "$FAILS step(s) failed"
  exit 1
fi
echo "all steps passed"
exit 0
