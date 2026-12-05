# GeoMap remote phase 4 - checkpoint 2026-12-04

Base 866d04d; candidate Preview only. Installed connector and hosted production database unchanged.

Implemented:
- Progress sync from actual local job state/engine percentage with fenced lease. Unknown progress stays unknown; upload result stage shown separately.
- Verified remote ZIP publication: one existing package, local manifest integrity, signed upload and signed GET readback SHA-256, then server HEAD and fenced publication. Links are scoped to job + digest. Remote ZIP limit 1 GiB; larger results remain local and need review. This is a conservative initial quota (five reserved jobs, up to 500 MiB photos + 1 GiB ZIP each).
- Authenticated download button with expiry, signed URL max 300 seconds and never beyond 168 hours after publication. Partial and complete deliveries distinct.
- Cleanup every minute while the enabled notebook agent is online, independent of engine work. Expired results block new downloads; cloud original copies and ZIP removed only through fixed keys, HEAD absence confirmed before releasing quota. History and local copies preserved. Retry on failure. If notebook offline, physical cleanup waits until reconnect; configure independent cloud lifecycle/backstop and validate before activation. Abandoned uploads and manual-review jobs are not auto-deleted by this routine.
- QA: 28 Python tests, 15 Node tests passed; PostgreSQL 18 scratch transaction tested queue, reserve, processing, progress, publication, expiry and cleanup and rolled back. Actual existing local result ZIP (99,956,163 bytes, 40 entries) copied to simulated storage and verified SHA-256; no private photo or result transferred to cloud.
- Pending: full Next build, deployment verification, actual Preview R2 PUT/GET/CORS/HEAD/DELETE, isolated hosted schema, scoped WebODM user/project and worker credentials, install coordinated candidate agent, real mobile end-to-end and interruption tests. No production migration or public local port.
- Additional opt-in flag GEOMAP_REMOTE_RESULTS_ENABLE=yes on Preview and local candidate. Do not enable until all real acceptance gates pass. Do not expose signed links in logs.
