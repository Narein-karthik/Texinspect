# Security and reliability rollout

**Do not deploy these rules or the new frontend independently to production.** No live Firebase changes have been made.

## Before deployment

1. Export/backup Firestore. Verify each existing `users/{uid}.factoryId` against the actual factory assignment; do not guess based on company or customer names. Add an explicit factory ID for users missing it. Public inspector signup still enters `factory-1` (existing behavior); change the onboarding policy separately if invite-only access is required.
2. Backfill `inspections/{id}.factoryId` from the verified owner's factory assignment using trusted Admin SDK tooling. Do not change owner IDs, report values, or verdicts. Inspect any records with missing/unknown owners manually. Existing owners can read older reports, but factory-scoped admin queries do not include unassigned records. Until backfilled, these records are absent from the admin dashboard.
3. Enable/confirm the Firebase Storage bucket and billing. Apply `storage.rules` and configure bucket CORS for the actual TexInspect origin(s) so authenticated SDK `getBlob` works. The Storage rules assume the default Firestore database. Verify that this matches production. Never use public download-token URLs for new evidence.
4. Test Firestore and Storage rules in a disposable emulator/staging project: unauthenticated requests, owner vs another owner, same-factory vs different-factory admin, profile role/factory tampering, invalid totals, invalid image type/size, and permissions for historical data. Firebase Rules cannot iterate arbitrary nested list entries; current nested defect validation is client-side, so a trusted server validation workflow is still needed for tamper-resistant scoring.
5. Test old data and new reports, evidence uploads, A4 prints, two account sessions, airplane mode, reconnect, failed upload, failed database write, and refresh while offline using disposable records. Roll out together after staging sign-off.

## Offline behavior

The browser stores only pending edits by authenticated UID in IndexedDB, never a persisted role or synced report registry. The new outbox overlays queued revisions on incoming snapshots and retries when connectivity returns or on manual sync. Failed writes are retained; successful writes clear only the same local revision. The old cache's owner-specific records are archived under `tex-inspect-legacy-recovery:<uid>` before removal; only explicitly pending legacy entries are replayed automatically because old sync flags were unreliable. Keep that archive until old devices are checked. An offline cold start may require reconnecting to verify the account; pending drafts remain on disk. The report editor can merge separate edits. A conflicting queued revision stays on the device for review. Simultaneous offline work in multiple tabs still needs testing. Browser data clearing can remove local drafts.

## Evidence

New/edited JPEG, PNG or WebP evidence is uploaded to factory/owner/inspection-scoped objects using content hashes, and Firestore stores `storage://` paths. Existing embedded images and older private paths remain readable. The report editor skips unchanged legacy images. Queued inspection writes can migrate embedded images to the new path. Photos are fetched on demand through authenticated SDK `getBlob`. Failed uploads preserve the local queue. Deleting old evidence/orphaned objects needs trusted cleanup tooling and a retention policy; it is not performed automatically.

## Performance and monitoring

Routes load on demand, the hero uses a compressed JPEG, and report lists paginate in the browser (25 items/page). This preserves complete search, filters, and dashboard counts; Firestore still subscribes to all authorized inspections. Server-side cursor pagination and aggregate summaries remain a future architectural change. Error logging is structured and deliberately excludes raw payloads, email addresses, IDs and credentials; no third-party monitoring service is connected.

The local Firestore rule test can be run with a Java 21+ Firebase CLI: `firebase emulators:exec --only firestore --project demo-texinspect --config firebase.json 'node tests/firestoreRules.emulator.mjs'`. It refuses non-local emulator hosts. Storage emulator and real browser end-to-end verification are still required.
