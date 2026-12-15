#!/usr/bin/env bash
# scripts/sb-lab.sh <supabase args...> : the only way to run the Supabase CLI against Lab.
# Fail-closed: refuses if any argument names production or a raw DB URL, if the linked
# project is not Lab, or if the platform does not call it "VINALL lab".
set -euo pipefail
LAB=obqwjntjlyuawmybkddm; PROD=cqfxyebejpkyhswolrwi
root="$(cd "$(dirname "$0")/.." && pwd)"
for a in "$@"; do
  case "$a" in *"$PROD"*) echo "sb-lab: REFUSED: argument names PRODUCTION ($PROD)" >&2; exit 3;; esac
  case "$a" in --db-url*|postgres://*|postgresql://*) echo "sb-lab: REFUSED: raw DB URLs are not allowed; use the link" >&2; exit 3;; esac
done
link="$root/supabase/.temp/linked-project.json"
[ -f "$link" ] || { echo "sb-lab: REFUSED: no link file; run: supabase link --project-ref $LAB" >&2; exit 3; }
ref=$(sed -n 's/.*"ref":"\([a-z]*\)".*/\1/p' "$link"); name=$(sed -n 's/.*"name":"\([^"]*\)".*/\1/p' "$link")
[ "$ref" = "$LAB" ] || { echo "sb-lab: REFUSED: linked to '$ref' ($name), not Lab $LAB" >&2; exit 3; }
[ "$(cat "$root/supabase/.temp/project-ref" 2>/dev/null || echo "$LAB")" = "$LAB" ] || { echo "sb-lab: REFUSED: .temp/project-ref is not Lab" >&2; exit 3; }
# Independent identity check: ask the platform what this ref is called.
live=$(supabase projects list -o json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const p=JSON.parse(s).find(x=>(x.ref||x.id)===process.argv[1]);process.stdout.write(p?p.name:"")})' "$LAB")
[ "$live" = "VINALL lab" ] || { echo "sb-lab: REFUSED: platform says $LAB is '$live', expected 'VINALL lab'" >&2; exit 3; }
echo "sb-lab: Lab $LAB ('$live') confirmed" >&2
cd "$root" && exec supabase "$@"
