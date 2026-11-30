#!/usr/bin/env bash
# Happy-path smoke check for the typed counter and owner flows, plus /api/browse.
# Usage: scripts/smoke.sh [BASE_URL]   (default http://localhost:3000)
# Prints PASS/FAIL/SKIP per step; exits 1 if any step FAILs.

BASE="${1:-http://localhost:3000}"
BASE="${BASE%/}"
# CAN_AGE=1 only for a local run with the compose postgres up; SMOKE_NO_DB=1 forces it off (to test the remote path).
CAN_AGE=0
case "$BASE" in
  *://localhost|*://localhost:*|*://127.0.0.1|*://127.0.0.1:*)
    if [ -z "${SMOKE_NO_DB:-}" ] && docker compose ps postgres >/dev/null 2>&1; then CAN_AGE=1; fi ;;
esac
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

# post_slow PATH JSON -> like post, for calls that wait on a restock run (up to ~40 s)
post_slow() {
  HTTP_CODE=$(curl -s --max-time 60 -o "$TMP" -w '%{http_code}' -X POST \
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

# 8. text with no item words -> "Puriyala"
post /api/counter/text '{"text":"rendu"}'
check "8 unknown text reply" '
if "Puriyala" not in str(d.get("reply", "")):
    err = "reply is " + repr(d.get("reply"))
'

# 9. pages load
for p in /counter /owner /browse /distributor/sri-balaji; do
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

# 11. owner reset
post /api/owner/reset "{}"
check "11 owner reset" '
if d.get("ok") is not True:
    err = "ok is not true"
'

# 12. "toor dal evlo irukku" -> item card
post /api/owner/text '{"text":"toor dal evlo irukku"}'
check "12 owner item card" '
if not d.get("card"):
    err = "no card in response"
elif d["card"].get("kind") != "item":
    err = "card kind is " + str(d["card"].get("kind"))
'

# 13. "ponni rice 20 kilo vandhuchu" -> stock change
post /api/owner/text '{"text":"ponni rice 20 kilo vandhuchu"}'
check "13 owner add stock" '
if not any(c.get("kind") == "stock" for c in d.get("changes", [])):
    err = "no stock change in draft"
'

# 14. "ponni rice kilo 72" -> price change
post /api/owner/text '{"text":"ponni rice kilo 72"}'
check "14 owner price change" '
if not any(c.get("kind") == "price" for c in d.get("changes", [])):
    err = "no price change in draft"
'

# 15. "restock" -> restock change (waits for the run, up to ~40 s)
post_slow /api/owner/text '{"text":"restock"}'
check "15 owner restock" '
if not any(c.get("kind") == "restock" for c in d.get("changes", [])):
    err = "no restock change in draft"
'

# 16. "approve" -> confirm read-back
post /api/owner/text '{"text":"approve"}'
check "16 owner approve read-back" '
if d.get("phase") != "confirm":
    err = "phase is " + str(d.get("phase"))
'

# 17. "aama" -> saved
post /api/owner/text '{"text":"aama"}'
check "17 owner saved" '
if d.get("phase") != "saved":
    err = "phase is " + str(d.get("phase"))
'

# 18. "innaiku sales" -> sales card
post /api/owner/text '{"text":"innaiku sales"}'
check "18 owner sales card" '
if (d.get("card") or {}).get("kind") != "sales":
    err = "card kind is " + str((d.get("card") or {}).get("kind"))
'

# 19. GET /api/browse -> products
get /api/browse
check "19 GET /api/browse products" '
if not d.get("products"):
    err = "no products in response"
'

# ---- day-to-day checks: counter then owner, each against a freshly reset shop ----

# browse_val SKU FIELD -> prints that product field from /api/browse (empty on failure)
browse_val() {
  get /api/browse
  python3 -c "import json, sys
d = json.load(open(sys.argv[1]))
print(next((p[sys.argv[3]] for p in d.get('products', []) if p['sku'] == sys.argv[2]), ''))" "$TMP" "$1" "$2" 2>/dev/null
}

ns_total() {
  get /api/browse
  python3 -c "import json,sys;print(sum(r['n'] for r in json.load(open(sys.argv[1]))['missed']['notStocked']))" "$TMP"
}

# 20. fresh start: reset counter (also reseeds stock) and owner
post /api/counter/reset "{}"
post /api/owner/reset "{}"
check "20 reset counter and owner" '
if d.get("ok") is not True:
    err = "ok is not true"
'

# 21. counter: add one item
post /api/counter/text '{"text":"oru salt"}'
check "21 counter add salt" '
if not any("salt" in l["title"].lower() for l in d.get("bill", {}).get("lines", [])):
    err = "no Salt line in bill"
'

# 22. several matches ask (oil)
post /api/counter/text '{"text":"oil"}'
check "22 counter several matches ask" '
r = d.get("reply", "")
if r.lower().count("oil") < 2 or len(d.get("bill", {}).get("lines", [])) != 1:
    err = "reply is " + repr(r)
'

# 23. naming one picks it
post /api/counter/text '{"text":"sundrop"}'
check "23 counter name picks Sundrop" '
lines = d.get("bill", {}).get("lines", [])
if not any("sundrop" in l["title"].lower() for l in lines):
    err = "no Sundrop line in bill"
'

# 24b. out-of-stock ask raises that product 7-day count
MISS_BEFORE="$(browse_val AASHIRVAAD_ATTA_5_KG missed)"
post /api/counter/text '{"text":"oru Aashirvaad atta"}'
post /api/counter/text '{"text":"atta vendam"}'
MISS_AFTER="$(browse_val AASHIRVAAD_ATTA_5_KG missed)"
if [ "$((${MISS_AFTER:-0} - ${MISS_BEFORE:-0}))" = "1" ]; then
  pass "24b out-of-stock ask adds 1 to Aashirvaad missed (7 d) $MISS_BEFORE -> $MISS_AFTER"
else
  fail "24b out-of-stock ask adds 1 to missed" "$MISS_BEFORE -> $MISS_AFTER"
fi

# age_missed -> backdate logged missed asks past the 3-minute one-count-per-ask window
age_missed() {
  docker compose exec -T postgres psql -q -U kirana -d kirana -c "update lost_sales set created_at = created_at - interval '10 minutes'" >/dev/null 2>&1
}

# 24c. spoken spelling counts under Aashirvaad; a bare "aame" logs nothing
if [ "$CAN_AGE" = 1 ]; then age_missed; fi
get /api/browse
NS_BEFORE="$(python3 -c "import json,sys;print(sum(r['n'] for r in json.load(open(sys.argv[1]))['missed']['notStocked']))" "$TMP")"
SP_BEFORE="$(browse_val AASHIRVAAD_ATTA_5_KG missed)"
post /api/counter/text '{"text":"aashirwad aata"}'
SP_AFTER="$(browse_val AASHIRVAAD_ATTA_5_KG missed)"
NS_AFTER="$(python3 -c "import json,sys;print(sum(r['n'] for r in json.load(open(sys.argv[1]))['missed']['notStocked']))" "$TMP")"
if [ "$CAN_AGE" != 1 ]; then
  skip "24c aashirwad aata counts under Aashirvaad" "needs local db to age missed asks"
elif [ "$((${SP_AFTER:-0} - ${SP_BEFORE:-0}))" = "1" ] && [ "$NS_BEFORE" = "$NS_AFTER" ]; then
  pass "24c aashirwad aata counts under Aashirvaad $SP_BEFORE -> $SP_AFTER, notStocked unchanged"
else
  fail "24c aashirwad aata counts under Aashirvaad" "$SP_BEFORE -> $SP_AFTER, notStocked $NS_BEFORE -> $NS_AFTER"
fi
post /api/counter/text '{"text":"aame"}'
get /api/browse
NS_AFTER2="$(python3 -c "import json,sys;print(sum(r['n'] for r in json.load(open(sys.argv[1]))['missed']['notStocked']))" "$TMP")"
if [ "$NS_AFTER2" = "$NS_AFTER" ]; then
  pass "24d aame logs no missed row"
else
  fail "24d aame logs no missed row" "$NS_AFTER -> $NS_AFTER2"
fi

# 24e. voice check_stock logs an out-of-stock ask once (a repeat within 3 minutes adds nothing)
if [ "$CAN_AGE" = 1 ]; then age_missed; fi
NS_E0="$(ns_total)"
V_BEFORE="$(browse_val AASHIRVAAD_ATTA_5_KG missed)"
get "/api/counter/stock?q=aashirvaad%20atta"
V_AFTER1="$(browse_val AASHIRVAAD_ATTA_5_KG missed)"
get "/api/counter/stock?q=aashirvaad%20atta"
V_AFTER2="$(browse_val AASHIRVAAD_ATTA_5_KG missed)"
if [ "$CAN_AGE" != 1 ]; then
  skip "24e check_stock logs out-of-stock once" "needs local db to age missed asks"
elif [ "$((${V_AFTER1:-0} - ${V_BEFORE:-0}))" = "1" ] && [ "$V_AFTER2" = "$V_AFTER1" ]; then
  pass "24e check_stock logs out-of-stock once $V_BEFORE -> $V_AFTER1 -> $V_AFTER2"
else
  fail "24e check_stock logs out-of-stock once" "$V_BEFORE -> $V_AFTER1 -> $V_AFTER2"
fi

# 24f. a partly matching phrase is never logged as not stocked; it resolves or returns nearMatches with Chakra Gold
get "/api/counter/stock?q=TKG%20teen%20teen%20packet%20Chakra%20Gold%20tea"
check "24f TKG phrase resolves or returns nearMatches with Chakra Gold" '
ms = d.get("matches", []) + d.get("nearMatches", [])
if d.get("notStocked") or not any("chakra gold" in m["title"].lower() for m in ms):
    err = "response " + str(d)
'
NS_F="$(ns_total)"
if [ "$NS_E0" = "$NS_F" ]; then
  pass "24g TKG phrase leaves notStocked unchanged $NS_E0 -> $NS_F"
else
  fail "24g TKG phrase leaves notStocked unchanged" "$NS_E0 -> $NS_F"
fi

# 24. out of stock -> substitute, "seri" adds it
post /api/counter/text '{"text":"oru Aashirvaad atta"}'
OOS_OFFER=no; grep -q Pillsbury "$TMP" && OOS_OFFER=yes
post /api/counter/text '{"text":"seri"}'
check "24 counter out-of-stock substitute + seri" '
lines = d.get("bill", {}).get("lines", [])
if "'"$OOS_OFFER"'" != "yes":
    err = "no Pillsbury offer in reply"
elif not any("pillsbury" in l["title"].lower() for l in lines):
    err = "no Pillsbury line after seri"
'

# 25. "<item> vendam" removes
post /api/counter/text '{"text":"pillsbury vendam"}'
check "25 counter item vendam removes" '
lines = d.get("bill", {}).get("lines", [])
if any("pillsbury" in l["title"].lower() for l in lines):
    err = "Pillsbury still in bill"
elif len(lines) != 2:
    err = "expected 2 lines, got " + str(len(lines))
'

# 26. bill pannu -> checkout + UPI
post /api/counter/text '{"text":"bill pannu"}'
check "26 counter bill pannu checkout + UPI" '
if d.get("bill", {}).get("status") != "checkout":
    err = "status is " + str(d.get("bill", {}).get("status"))
elif not ((d.get("upi") or {}).get("qrDataUrl") or "").startswith("data:image"):
    err = "no UPI QR"
'
SALT_BEFORE="$(browse_val SALT_1_KG stock)"
SUN_BEFORE="$(browse_val SUNDROP_SUNFLOWER_OIL_1_L stock)"
SALE_TOTAL=$((24 + 195))

# 27. paid -> sale saved, stock down, lastPaid set
post /api/counter/text '{"text":"paid"}'
SALT_AFTER="$(browse_val SALT_1_KG stock)"
SUN_AFTER="$(browse_val SUNDROP_SUNFLOWER_OIL_1_L stock)"
get /api/counter/state
check "27 counter paid: stock down, lastPaid set" '
lp = d.get("lastPaid") or {}
if not lp.get("id"):
    err = "lastPaid not set"
elif lp.get("total") != '"$SALE_TOTAL"':
    err = "lastPaid total " + str(lp.get("total")) + " != '"$SALE_TOTAL"'"
elif ('"${SALT_BEFORE:-0}"' - '"${SALT_AFTER:-0}"', '"${SUN_BEFORE:-0}"' - '"${SUN_AFTER:-0}"') != (1, 1):
    err = "stock before/after salt " + "'"$SALT_BEFORE/$SALT_AFTER"'" + " sundrop " + "'"$SUN_BEFORE/$SUN_AFTER"'"
'

# 28. text with no item words -> Puriyala
post /api/counter/text '{"text":"rendu"}'
check "28 counter unknown text" '
if "Puriyala" not in str(d.get("reply", "")):
    err = "reply is " + repr(d.get("reply"))
'

# 28b. lookup: products mentioned in a whole sentence (Aashirvaad still out of stock here)
if [ "$CAN_AGE" = 1 ]; then age_missed; fi
LK_BEFORE="$(browse_val AASHIRVAAD_ATTA_5_KG missed)"
get "/api/counter/lookup?text=Aashirvaad%20aattu%20anju%20kilo%20irukkaa"
check "28b lookup Aashirvaad out of stock with Pillsbury substitute" '
m = d.get("mentioned", [])
if len(m) != 1 or "aashirvaad" not in m[0]["title"].lower() or m[0]["available"] is not False or "pillsbury" not in m[0].get("substitute", {}).get("title", "").lower():
    err = "response " + str(d)
'
LK_AFTER="$(browse_val AASHIRVAAD_ATTA_5_KG missed)"
if [ "$CAN_AGE" != 1 ]; then
  skip "28c lookup logs the missed ask once" "needs local db to age missed asks"
elif [ "$((${LK_AFTER:-0} - ${LK_BEFORE:-0}))" = "1" ]; then
  pass "28c lookup logs the missed ask $LK_BEFORE -> $LK_AFTER"
else
  fail "28c lookup logs the missed ask" "$LK_BEFORE -> $LK_AFTER"
fi
if [ "$CAN_AGE" = 1 ]; then age_missed; fi
LK_B2="$(browse_val AASHIRVAAD_ATTA_5_KG missed)"
get "/api/counter/lookup?text=Pillsbury%20atta%20irukkaa"
check "28d lookup Pillsbury is available" '
m = d.get("mentioned", [])
if len(m) != 1 or "pillsbury" not in m[0]["title"].lower() or m[0]["available"] is not True:
    err = "response " + str(d)
'
get "/api/counter/lookup?text=atta%20irukka"
check "28e lookup atta gives candidates only" '
if d.get("mentioned") or not d.get("candidates"):
    err = "response " + str(d)
'
LK_B3="$(browse_val AASHIRVAAD_ATTA_5_KG missed)"
if [ "$LK_B2" = "$LK_B3" ]; then
  pass "28f Pillsbury and generic lookups log nothing"
else
  fail "28f Pillsbury and generic lookups log nothing" "$LK_B2 -> $LK_B3"
fi

# 29. owner item card
AASH_BEFORE="$(browse_val AASHIRVAAD_ATTA_5_KG stock)"
post /api/owner/text '{"text":"toor dal evlo irukku"}'
check "29 owner item card" '
c = d.get("card") or {}
if c.get("kind") != "item" or "toor" not in c.get("title", "").lower():
    err = "card is " + str(c.get("kind")) + " " + str(c.get("title"))
'

# 30. stock-in for an out-of-stock item
post /api/owner/text '{"text":"aashirvaad atta 10 vandhuchu"}'
check "30 owner stock-in out-of-stock item +10" '
s = [c for c in d.get("changes", []) if c["kind"] == "stock"]
if len(s) != 1 or "aashirvaad" not in s[0]["title"].lower() or s[0]["label"] != "+10":
    err = "stock changes: " + str(s)
'

# 31. ambiguous stock-in asks, nothing changes
post /api/owner/text '{"text":"atta 5 vandhuchu"}'
check "31 owner ambiguous stock-in asks" '
r = d.get("reply", "")
s = [c for c in d.get("changes", []) if c["kind"] == "stock"]
if "Aashirvaad" not in r or "Pillsbury" not in r or "Edhu" not in r:
    err = "reply is " + repr(r)
elif len(s) != 1 or s[0]["label"] != "+10":
    err = "draft changed: " + str(s)
'

# 32. naming one picks it (merges into the Aashirvaad line)
post /api/owner/text '{"text":"aashirvaad"}'
check "32 owner name picks Aashirvaad (+5)" '
s = [c for c in d.get("changes", []) if c["kind"] == "stock"]
if len(s) != 1 or s[0]["label"] != "+15" or "aashirvaad" not in s[0]["title"].lower():
    err = "stock changes: " + str(s)
'

# 33. price per kilo on a 5 kg pack
post /api/owner/text '{"text":"ponni rice kilo 72"}'
check "33 owner price per kilo -> 360" '
p = [c for c in d.get("changes", []) if c["kind"] == "price"]
if len(p) != 1 or not p[0]["label"].endswith("360"):
    err = "price changes: " + str(p)
'

# 34. price guard
post /api/owner/text '{"text":"ponni rice vilai 72"}'
check "34 owner price guard, no change" '
p = [c for c in d.get("changes", []) if c["kind"] == "price"]
if len(p) != 1 or not p[0]["label"].endswith("360"):
    err = "price changes: " + str(p)
'

# 35. correction
post /api/owner/text '{"text":"thappu 345"}'
check "35 owner correction -> 345" '
p = [c for c in d.get("changes", []) if c["kind"] == "price"]
if len(p) != 1 or not p[0]["label"].endswith("345"):
    err = "price changes: " + str(p)
'

# 36. undo removes the last line
post /api/owner/text '{"text":"thappu"}'
check "36 owner undo removes last line" '
if any(c["kind"] == "price" for c in d.get("changes", [])):
    err = "price line still there"
'

# 37. set the price again, now 345
post /api/owner/text '{"text":"ponni rice kilo 69"}'
check "37 owner price again -> 345" '
p = [c for c in d.get("changes", []) if c["kind"] == "price"]
if len(p) != 1 or not p[0]["label"].endswith("345"):
    err = "price changes: " + str(p)
'

# 38. low card
post /api/owner/text '{"text":"enna stock kammi"}'
check "38 owner low card" '
if (d.get("card") or {}).get("kind") != "low":
    err = "card kind is " + str((d.get("card") or {}).get("kind"))
'

# 39. restock line
post_slow /api/owner/text '{"text":"restock"}'
check "39 owner restock line" '
if not any(c["kind"] == "restock" for c in d.get("changes", [])):
    err = "no restock change in draft"
'

# 40. approve -> confirm
post /api/owner/text '{"text":"approve"}'
check "40 owner approve -> confirm" '
if d.get("phase") != "confirm":
    err = "phase is " + str(d.get("phase"))
'

# 41. vendam -> back to edit, drafts kept
post /api/owner/text '{"text":"vendam"}'
check "41 owner vendam -> edit, drafts kept" '
kinds = sorted(c["kind"] for c in d.get("changes", []))
if d.get("phase") != "edit" or kinds != ["price", "restock", "stock"]:
    err = "phase " + str(d.get("phase")) + " changes " + str(kinds)
'

# 42. approve again -> confirm
post /api/owner/text '{"text":"approve"}'
check "42 owner approve again -> confirm" '
if d.get("phase") != "confirm":
    err = "phase is " + str(d.get("phase"))
'

# 43. aama -> saved
post /api/owner/text '{"text":"aama"}'
check "43 owner aama -> saved" '
if d.get("phase") != "saved":
    err = "phase is " + str(d.get("phase"))
'

# 44. browse shows the new stock and price
AASH_AFTER="$(browse_val AASHIRVAAD_ATTA_5_KG stock)"
PONNI_PRICE="$(browse_val PONNI_RICE_5_KG price)"
if [ "$((${AASH_AFTER:-0} - ${AASH_BEFORE:-0}))" = "15" ] && [ "$PONNI_PRICE" = "345.0" -o "$PONNI_PRICE" = "345" ]; then
  pass "44 browse shows Aashirvaad stock +15 and Ponni price 345"
else
  fail "44 browse shows new stock and price" "Aashirvaad $AASH_BEFORE -> $AASH_AFTER, Ponni price $PONNI_PRICE"
fi

# 45. sales card includes the counter sale from this run
post /api/owner/text '{"text":"innaiku sales"}'
check "45 owner sales card includes counter sale" '
c = d.get("card") or {}
n = int("".join(ch for ch in c.get("big", "") if ch.isdigit()) or 0)
if c.get("kind") != "sales" or n < '"$SALE_TOTAL"':
    err = "card " + str(c.get("kind")) + " big " + str(c.get("big"))
'

# 46. not-stocked ask: typed reply is not Puriyala and the miss is logged
post /api/counter/text '{"text":"oru horlicks"}'
check "46 not-stocked ask: reply is not Puriyala" '
if "puriyala" in d.get("reply", "").lower() or not d.get("reply"):
    err = "reply: " + str(d.get("reply"))
'
get /api/browse
check "47 browse missed.notStocked lists horlicks" '
if not any("horlicks" in r["text"] for r in d.get("missed", {}).get("notStocked", [])):
    err = "notStocked: " + str(d.get("missed", {}).get("notStocked"))
'

# 48. owner missed card
post /api/owner/text '{"text":"enna kettaanga"}'
check "48 owner missed card has a Not stocked row" '
c = d.get("card") or {}
if c.get("kind") != "missed" or not any("Not stocked" in r["label"] for r in c.get("rows", [])):
    err = "card " + str(c.get("kind")) + " rows " + str(c.get("rows"))
'

# 49. grounded bill and empty checkout
post /api/counter/reset "{}"
post /api/counter/checkout "{}"
if [ "$HTTP_CODE" = "400" ] && grep -q "bill is empty" "$TMP"; then pass "49a empty checkout refused"; else fail "49a empty checkout refused" "HTTP $HTTP_CODE $(head -c 120 "$TMP")"; fi
get /api/counter/state
check "49b bill still open" '
if d.get("bill", {}).get("status") != "open":
    err = "status " + str(d.get("bill", {}).get("status"))
'
get "/api/counter/lookup?text=marie%20biscuit"
check "49c lookup has empty bill and mention" '
b = d.get("bill") or {}
if b.get("total") != 0 or b.get("lines") != [] or not d.get("mentioned"):
    err = str(b) + " mentioned " + str(len(d.get("mentioned", [])))
'
MARIE_SKU=$(python3 -c "import json; print(json.load(open('$TMP'))['mentioned'][0]['sku'])" 2>/dev/null)
MARIE_PRICE=$(python3 -c "import json; print(json.load(open('$TMP'))['mentioned'][0]['price'])" 2>/dev/null)
post /api/counter/bill/lines "{\"sku\":\"$MARIE_SKU\",\"qty\":1}"
get "/api/counter/lookup?text=marie%20biscuit"
check "49d lookup shows bill total after add" '
b = d.get("bill") or {}
if float(b.get("total", -1)) != float('"$MARIE_PRICE"') or len(b.get("lines", [])) != 1:
    err = str(b)
'

# 49e. bill/lines resolves item names on the server (the LLM guesses sku codes)
post /api/counter/reset "{}"
post /api/counter/bill/lines '{"item":"Pillsbury Chakki atta 5 kg","qty":2,"mode":"add"}'
check "49e item name adds 2 Pillsbury" '
if len(d.get("lines", [])) != 1 or d["lines"][0]["qty"] != 2 or d.get("total") != 2 * d["lines"][0]["unitPrice"]:
    err = str(d)
'
post /api/counter/bill/lines '{"sku":"PILLSBURY_CHAKKI_ATTA","item":"pillsbury atta","qty":1,"mode":"add"}'
check "49f bad sku falls back to the name, qty 3" '
if len(d.get("lines", [])) != 1 or d["lines"][0]["qty"] != 3:
    err = str(d)
'
post /api/counter/bill/lines '{"item":"aashirvaad atta","qty":1,"mode":"add"}'
check "49g out of stock item returns error with Pillsbury substitute" '
if "not available" not in d.get("error", "") or "pillsbury" not in d.get("substitute", {}).get("title", "").lower():
    err = str(d)
'

# 49h. owner undo by item name (no ids)
post /api/owner/reset "{}"
post /api/owner/changes '{"kind":"stock","item":"pillsbury atta","qty":5}'
post /api/owner/changes '{"kind":"stock","item":"marie biscuit","qty":3}'
post /api/owner/undo '{"item":"pillsbury atta"}'
check "49h owner undo by item removes only that draft line" '
t = [c["title"].lower() for c in d.get("changes", [])]
if len(t) != 1 or "marie" not in t[0] or "pillsbury" not in str(d.get("removed", {})).lower():
    err = str(d)
'

# 50. leave the shop clean
post /api/counter/reset "{}"
post /api/owner/reset "{}"
check "50 reset counter and owner at the end" '
if d.get("ok") is not True:
    err = "ok is not true"
'

if [ "$FAILS" -gt 0 ]; then
  echo "$FAILS step(s) failed"
  exit 1
fi
echo "all steps passed"
exit 0
