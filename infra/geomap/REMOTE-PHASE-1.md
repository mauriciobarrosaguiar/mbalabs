# GeoMap remote phase 1 — checkpoint 2026-12-04

Isolated branch from 47c63d4; existing installed connector 0.5.2 remains unchanged.
- Remote intake validates a fixed private R2 path, SHA-256, exact byte count, 5–30 distinct JPEGs, 500 MiB total, and disk capacity; no inbound port or credentials stored. Remote ID maps to an exclusive local folder; an ambiguous prior intake requires reconciliation.
- R2 signing primitive restricted to Preview, fixed bucket and object names, five-minute expiry, signed upload size/content type. Caller must enforce authentication, ownership and quota first. No public API exposes this primitive yet.
- 13 Python tests passed, including existing automatic processing regression tests. Real intake replay used 7 original local JPEGs (37,743,564 bytes) with identical hashes, temporary destination, no upload and no engine submission. This does not certify cloud transfer or photogrammetry.
- Next: persistent authenticated queue with exclusive claim/heartbeat, worker credential and WebODM service authentication (do not reuse browser session), private direct upload/CORS and quota/reservation, results verification and signed downloads, 7-day retention, mobile end-to-end acceptance. No email. No production migration/deployment. No direct exposure of localhost.
- R2 browser PUT with signed Content-Length requires real browser/CORS verification before enabling. Signed links are reusable until expiry; verify digest against sealed manifest before local submission. No real R2 request made.
