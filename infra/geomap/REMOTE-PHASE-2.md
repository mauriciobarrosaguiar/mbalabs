# GeoMap remote phase 2 - checkpoint 2026-12-04

Base: 295610a, feat/geomap-remote-phase-1. Installed connector 0.5.2 unchanged.

Implemented:
- Candidate PostgreSQL queue with RLS, service-only grants, fixed owner/device binding, FIFO, one active job per device, 120-second lease and fencing, heartbeat, idempotent enqueue with sealed manifest limits, five-job cap per owner.
- Preview-only, opt-in HTTPS worker API. Dedicated 256-bit worker token verified against server-side SHA-256; owner/device/project derived from server configuration, not request. GET URLs generated per claim, no credentials or signed URLs stored in queue.
- Outbound Python queue client, OS-level local lock, lease renewal during intake and before acknowledgement; interrupted/ambiguous attempts fail closed. No task submission in this phase. Staged status deliberately prevents further claims until processing lifecycle is implemented.
- Local PostgreSQL 18 scratch database: queue and enqueue SQL assertions passed in rollback transaction; scratch database dropped. Python targeted suite 20 passed; Node targeted suite 7 passed. No full Next build (dependencies absent in QA clone), real R2, real HTTPS preview or hosted DB test. SQL assertions simulate lease expiry and stale requests, not simultaneous PostgreSQL sessions.
- No hosted schema applied, no secrets created, no deployment, no active worker configured. Do not enable the intake worker alongside connector 0.5.2 until admission/restart coordination is implemented.

Next: authenticated mobile upload/init/finalize and storage quota/CORS; service WebODM auth and shared admission/recovery; processing status and verified result uploads; seven-day retention and real mobile acceptance. Do not expose NodeODM or local ports. No email.

Server Preview configuration (names only): GEOMAP_REMOTE_ENABLE, GEOMAP_REMOTE_OWNER_ID, GEOMAP_REMOTE_DEVICE_ID, GEOMAP_REMOTE_LOCAL_PROJECT, GEOMAP_REMOTE_TOKEN_SHA256 plus existing Supabase and R2 configuration. Local connector config (names only): GEOMAP_REMOTE_ENABLE, GEOMAP_REMOTE_QUEUE_URL, GEOMAP_REMOTE_WORKER_TOKEN, GEOMAP_REMOTE_R2_HOST, GEOMAP_REMOTE_LOCAL_PROJECT. Dedicated scoped token, not the Supabase service role.
