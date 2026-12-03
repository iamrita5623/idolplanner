# Isolated cloud media design — 222 test only

Status: design only. No database, bucket, auth or production changes. Do not execute provisioning against the existing production project.

## Existing implementation
Production js/app-222.js uses idol_events and Base64 cover images, without Storage calls or ticketPhoto. Test uses isolated IndexedDB and a disabled Supabase adapter. Keep test local storage and full JSON backups readable.

## Isolation
Prefer a dedicated test Supabase project after confirming free project availability. Separate auth sessions, database, bucket, and credentials. Never use service_role or secret credentials in browser/GitHub. If a test project is unavailable, remain local until an explicitly approved isolation design is reviewed. Do not silently connect to the production project.

## Proposed media
Private bucket (test only), JPEG uploads with 1 MB object cap, owner UID as first path component, opaque generated media IDs, immutable paths per version. RLS SELECT/INSERT/DELETE limited to authenticated owner and bucket; deny anonymous access. No upsert or broad UPDATE policy. No public URLs. Authorized downloads or short-lived signed URLs; never persist signed URLs in backups. Scope browser cache by test account; clear account-scoped cloud cache on logout without deleting guest data. Verify two-account isolation.

Cloud media scope is limited to event.coverUrl and fandom.coverUrl. V101 retires physical ticket photo UI and upload processing; legacy event.ticketPhoto remains in existing records and full backup/import compatibility, but must never be uploaded to the cloud media bucket. The electronic ticket layout and ticket price remain unchanged. Keep cover fields compatible with existing local Base64. Add versioned media metadata only after contract tests. External HTTPS cover URLs remain external; never silently fetch or upload them. Preserve original image if upload fails. Compression: existing local pipeline; do not change visual crop or typography.

## Sync ordering
Local save succeeds independently and is immediately visible. On explicit authenticated sync: upload new immutable objects, verify success, commit corresponding metadata with revision/conflict check, then mark locally synced. Failed steps retain local image and retry state; do not report success. Never delete old object before new metadata commit; garbage collection deferred until safe reference checks, including concurrent devices and interrupted writes. No automatic production import, destructive replacement, or deleting unreferenced objects during initial tests.

## Backups
Full export must contain actual image bytes (or fail with a clear missing-image warning); signed URLs alone are not a backup. Restore must work offline, strip foreign account object references, validate image data and preserve local-first atomic import. Test legacy backups, media-rich backups, duplicate IDs, offline and quota failures.

## Cost and acceptance
Review actual Free plan quota and existing usage before provisioning. Track object bytes and egress; do not upgrade billing automatically. Confirm plan/project with user before creating cloud resources. Supabase docs: https://supabase.com/docs/guides/storage/security/access-control and https://supabase.com/docs/guides/storage/buckets/fundamentals .
Acceptance: local display without refresh; upload/replacement/delete; signed URL expiry; denied cross-account and anonymous access; interruption/retry; conflict handling; full backup round trip; logout/account switching; no writes to production. Cloud sync remains disabled until these pass.

## Scope decision (V101)
Only event and artist covers are eligible for future cloud image storage. Do not delete legacy physical ticket photos without separate explicit approval. Existing backups remain portable and legacy photos are retained locally even when the event is edited. Exclude legacy ticketPhoto bytes from future cloud payloads, including database JSON, not merely Storage uploads. No migration or billing change is authorized by this design.

## Provider decision gate (2026-12-04)
Verified official pricing: Supabase Free organization storage 1 GB; separate cached/uncached egress quotas 5 GB each shared across services; over-quota restrictions may apply. R2 Standard free usage 10 GB-month, 1 million Class A and 10 million Class B operations monthly; egress from R2 is free. Standard overage USD 0.015/GB-month, USD 4.50/million A and USD 0.36/million B, subject to billing unit rounding. R2 requires a subscription and can bill usage above the allowance. Budget alerts are not hard R2 spending caps; Workers limits do not cover R2. Do not activate billing without user approval.
At 200 KB per cover, 1 GB is approximately 5,000 images, 10 GB approximately 50,000 (decimal units; excludes overhead and other usage). Keep existing JPEG pipeline; consider an optional smaller upload target only after visual quality checks. For initial closed test, prefer Supabase private Storage if free quota and separate test project are confirmed. For larger rollout, R2 Standard may offer better economics but requires verified Supabase user identity on a separate media Worker, private bucket, owner-scoped authorization, rate limits, account-wide quota reservation and a conservative fail-closed upload threshold. Never trust client-provided ownership, never expose credentials or public bucket, never count an alert as a hard cap. Existing activity-search Worker is unchanged. No provider is provisioned or selected irreversibly; keep media adapter provider-neutral. If no billing risk is acceptable, use Supabase Free with local-only fallback and preserve full backup; do not enable R2.
Sources: https://developers.cloudflare.com/r2/pricing/ ; https://developers.cloudflare.com/billing/manage/spend-management/ ; https://developers.cloudflare.com/billing/understand/billing-policy/ ; https://supabase.com/docs/guides/platform/billing-on-supabase ; https://supabase.com/docs/guides/platform/manage-your-usage/egress ; https://supabase.com/docs/guides/storage/pricing .
