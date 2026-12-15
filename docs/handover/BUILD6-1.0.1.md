# 1.0.1 build 6 — search + artwork (2026-12-07)

## Root causes (measured)
- **Search:** build 5 spent up to 8 of Apple's ~20 calls/min/device on one album query (2 searches, artist completion, artist search + discography per hint). Typed like on a phone, 20 queries cost 99 Apple calls; the minute ran out and later queries sat behind it (6/20 expected record at #1, most never answered within 12 s). The hints route also passed Deezer's popularity as `rank`, which the ranker never reads (`pop`), so "sick" put an obscure "Sick" above SICKO MODE.
- **Artwork:** 97% of production ratings (2,421 rows) carry Deezer or Spotify sleeves; each was matched to Apple by name (artist search + discography), 20 calls/min, per device. A 464-record library had 4% of its sleeves 2 minutes after a cold start.

## Fix
- `api/_suggest.js` (via `/api/catalogue?path=hints`, no new route): Apple's own most-played charts (GB+US albums/songs, public RSS: Apple ids + sleeves, word-prefix match) + Deezer's popularity-ranked names and barcodes (text/UPC only; nothing Deezer is shown in the Apple build). Ranked server-side; edge-cached 6 h (60 s when the chart was not ready).
- `assets/apple.js`: chart records render with no Apple call; the rest resolve through ONE batched `lookup?upc=`; Apple's own search only with 12+ places free or when suggestions are thin; progressive render (`Rights.onSearch`); a query typed past drops its queued Apple calls; background lanes 14/10 of 20.
- `index.html` doSearch: your own records and unreleased (custom) songs matched locally; the list narrows while typing.
- Artwork: `path=upc` per record (Deezer id or name -> barcode, edge-cached a week, shared by every device) -> Apple 40 barcodes per lookup, normal lane; whole crate warmed at launch (barcode only); name search kept for on-screen misses; unreleased songs never looked up.

## Measured (desktop WebKit, iPhone transport emulated, live Apple; `scripts/tests/search-live6.spec.mjs`)
- Typed search, deployed route: 18/20 expected record #1 (build 5: 6/20); Apple calls 39-43 per 20 queries (build 5: 99); first rows typically 0.2-2.5 s. Mandatory six all #1. Under sustained rapid searching (~10 queries/min) a query can still wait for Apple's minute.
- "nit"/"nitr" songs: NITROUS is a Don Toliver ALBUM (no song of that name exists on Apple or Deezer); Songs shows its chart songs first (VOGUE, MSG, CENTERSTAGE · NITROUS); Albums shows NITROUS #1.
- Artwork, 464-record real library (names only), cold device: 48% at 15 s, 84% at 120 s, on-screen 12/12 from 15 s, 22 Apple calls (build 5: 4% at 120 s). First-ever lookups of a record (empty edge cache) are slower: 27% at 120 s.
- Not measured on a physical iPhone.
