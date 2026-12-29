# TexInspect staging setup and factory migration

This is an operator runbook. Do not deploy production rules or frontend until every gate has passed. On 2026-12-28 the production config identifies project `tex-proj`, default Firestore database, and bucket `tex-proj.firebasestorage.app`. Bucket availability and billing were not verified; the shell could not resolve Google's API host.

## 1. Prepare a separate staging project

- Create a **separate Firebase project** (choose a unique ID such as `texinspect-staging-<suffix>`). Keep Analytics disabled unless needed. Do not clone production records or real user identities.
- Enable Firestore in Native mode, using the default database; enable Google sign-in and temporarily Email/Password for the disposable integration test accounts.
- Set up Cloud Storage in the staging project only. Firebase requires Blaze billing for Storage; the owner must review and activate billing. Set budget alerts and remember that alerts do not cap spending. Verify bucket name from the console, not from a guessed URL.
- In Project settings > Your apps > Add web app, copy its public Firebase client configuration. Copy `.env.staging.example` to `.env.staging.local` and fill **only** staging values. Do not put service-account private keys in the frontend environment file or any `VITE_` variable.
- The staging app is started with `npm run dev:staging` and runs at `http://127.0.0.1:3001`. For Google login use `http://localhost:3001` if the project authorizes `localhost`; add the appropriate authorized domain in Authentication. `npm run build:staging` outputs to `dist-staging` rather than the live build. Missing or production-matching staging config fails closed. The browser title says STAGING.

## 2. Set staging permissions and CORS

Use the verified staging ID everywhere (replace placeholders). Authenticate Firebase CLI and Google Cloud CLI on your machine. No credentials are to be committed or pasted into chat. Enable the Storage rules service's Firestore lookup access if Firebase prompts for it.

```powershell
firebase deploy --only firestore:rules,storage --project STAGING_PROJECT_ID --config firebase.json
New-Item -ItemType Directory -Force migration-private | Out-Null
node scripts/generate-storage-cors.mjs --origin http://127.0.0.1:3001 --origin http://localhost:3001 --out migration-private/staging-cors.json
gcloud storage buckets describe gs://STAGING_BUCKET --format=json
gcloud storage buckets update gs://STAGING_BUCKET --cors-file=migration-private/staging-cors.json
```

Review existing CORS entries before any update; applying a file replaces the bucket's existing CORS configuration. Preserve other required entries. For a hosted staging site include its exact HTTPS origin. CORS is browser policy, not authentication: Storage Security Rules still govern access. Do not make the bucket public or generate bearer download-token links. Cross-service Firestore lookups require the default database.

## 3. Run the live staging integration suite

Use Google Application Default Credentials on your own machine (`gcloud auth application-default login`, or use an already-configured least-privilege operator identity). Do not share those credentials. The test uses unique synthetic accounts/factory IDs and the existing non-confidential hero JPEG as actual image bytes. It verifies owner and factory admin access, cross-factory/peer/anonymous denials, profile role/factory tampering, negative score rejection, scoped queries, real JPEG upload/download, MIME and size rejection. It deletes only the exact test records/accounts/objects it creates. It rejects the known production project ID and requires the matching default staging domain and bucket. When VITE_FIREBASE_CONFIG is also available, it checks for shared identifiers and keys. Use a separate staging project and confirm its identity first.

```powershell
node --env-file=.env.staging.local scripts/staging-integration.mjs --confirm-project STAGING_PROJECT_ID
```

## 4. Browser acceptance: offline reconnection and A4 protected evidence

Use a separate browser profile/window and the staging URL, not the live site. Sign in through Google as a test inspector (create user via signup, or use a disposable Google identity). Never upload real factory photos to staging.

| Check | Procedure | Pass criteria |
|---|---|---|
| Offline creation | Open DevTools Network > Offline; create inspection, add roll, log defect; attach a synthetic JPEG via the file picker. | Report remains visible and pending sync. No cloud write until online. |
| Reconnect | Return Network to Online; wait for sync indicator to clear; inspect Firestore/Storage using console for that one test record. | Same inspection ID, single report, factory ID assigned, `storage://` image reference, protected object exists; no Base64 in saved photo field. |
| Failed upload | Temporarily simulate network failure during an upload, then restore network and use retry. | Local evidence retained and eventually synced. |
| Cross-account | Sign out; sign in as unrelated staging inspector. | Previous user's pending reports/photos are not rendered. |
| Report/PDF | Reopen synced report online; wait for protected evidence to render; use Download/Print, Save as PDF. | Image visible on A4 report, correct title and metrics, no missing evidence warning, file opens. |
| Cold start | Reload while offline, then reconnect and sign in as the same verified staging inspector. | Pending report recovered and retried. Offline cold authentication may need reconnection; not an assertion of offline cold-start access. |

## 5. Production factory backfill: dry run first, no guessing

1. Use a verified Firestore backup/export and record the time. Stop/quiesce inspection edits during the actual migration window. Plan uses only account and report IDs/factory metadata, not business data/photos. Do not store plan or mapping in Git. `migration-private/` is ignored.
2. Prepare a reviewed mapping file, e.g. `migration-private/verified-factories.json`:

```json
{"projectId":"tex-proj","assignments":{"ACTUAL_REVIEWED_UID":"factory-1"}}
```

Every user identity needs a confirmed factory assignment. If existing `users.factoryId` values are verified, explicitly use `--trust-existing`; missing IDs still require a reviewed mapping. The script never overwrites a differing factory assignment or invents one; it flags unknown owners and conflicts. Its default mode is read-only.

```powershell
node scripts/backfill-factories.mjs --project tex-proj --mapping migration-private/verified-factories.json --plan migration-private/factory-plan.json
```

3. Review the generated plan and its counts. All blockers must be resolved. If the mapping changes or the plan is outdated, create a new plan filename; existing plan files are never overwritten. First exercise the same workflow with synthetic staging records and a staging mapping.
4. Only after backup, reviewed plan, staging sign-off and explicit migration approval, apply with exact project confirmation:

```powershell
node scripts/backfill-factories.mjs --project tex-proj --mapping migration-private/verified-factories.json --plan migration-private/factory-plan.json --apply --confirm-project tex-proj --backup-confirmed
```

If `--trust-existing` was used for planning, include it when applying. The apply path re-reads the data, compares a fingerprint, and checks document revisions and owner assignment in transactions before modifying only `factoryId`. A later failure can leave already-completed safe updates; create a fresh plan and reconcile rather than replaying a stale plan. The tool does not deploy rules, change ownership or delete reports. After completion run a new dry run; zero blockers and zero updates is the expected result.

## 6. Production promotion

Only after gates 1–5 pass: confirm production Storage billing, bucket and exact CORS origins; check existing rules and back up CORS settings. Deploy Firestore + Storage rules, then deploy the compatible frontend in a controlled window. The old frontend cannot edit reports once the scoped rules require `factoryId`, so coordinate the cutover and avoid simultaneous edits. Keep the previous deployment and backups available for a planned rollback; never loosen access rules merely to make a dashboard appear full.
