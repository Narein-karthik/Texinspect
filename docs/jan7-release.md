# TexInspect | January 7 release checklist

**December 29, 2026 · Staging verification.** The January application build is local. Firestore rules are deployed only to `texinspect-staging` (project number `18206130204`). Production was untouched.

## Decisions

- Score all rolls together using their total area. An automatic result of 40.00 points per 100 square metres or less passes. The owning inspector can select **Pass**, **Fail**, or **Auto**. A manual decision survives later edits. Revisit override permissions as the user base grows.
- Keep the inspector's local changes on the device until sync succeeds. A final report edit needs server confirmation. Check the sync status before switching devices.
- Require a provisioned staging profile with a matching UID, an assigned factory and explicit `active: true`. Inspectors access their own reports in that factory, managers have read-only factory report and photo access, and admins can delete reports in their factory.

## Local results

| Check | Result |
| --- | --- |
| TypeScript and automated tests | Passed, 49 tests |
| Production and staging builds | Passed with synthetic settings. Each output contained only the intended test configuration. Vite warned about the main and HEIC bundles. |
| Photo storage and print | Chrome generated a PDF with representative and defect photographs served by simulated protected Storage. Automated print tests cover pending and failed images. |
| Firestore rules | Ten local emulator permission cases passed. The deployed staging rules match local source and deny anonymous access. Five staging profiles are active and three test reports match their owners' factories. |
| Storage rules | Fifteen permission cases passed in the Firebase Rules simulator. Staging stays on Spark and has no bucket, so live uploads, authenticated downloads, and end-to-end photo reconnection remain unverified. |
| Offline sync | Automated tests cover local persistence, account switching, failed writes, reconnect retry and preserving newer local revisions. |

## Before release

1. **Infrastructure** · Verify the isolated staging Firebase project, sign-in, bucket, billing, permissions and allowed browser origins. Use the [staging guide](staging-and-backfill.md) and the staging environment template. Rebuild with the correct environment before use. The local test bundles contain synthetic settings.
2. **Security** · Run the staging checks with synthetic accounts. Confirm inspector ownership, allowed factory-admin reads, rejected cross-factory reads, and legacy photo access. Verify the factory mapping and review a dry run against a backup before any production migration.
3. **Product** · Confirm the signup and approval flow. Test two rolls of 100 m by 40 in and 50 m by 60 in with eight total points. Logging and editing must both show 4.50. Select Fail, edit and reopen, then select Auto. The result should return to Pass.
4. **QA** · Log a defect and test photo offline. Reconnect and confirm exactly one report and one photo. Retry a failed upload. Open the report as an authorized admin and verify the JPEG appears in the exported A4 PDF. Confirm a missing image blocks printing.
5. **Delivery** · Confirm the hosting plan and domain routes, backups, rollback and handover. Approve the tested build and corresponding rules together before releasing.

Use `npm run lint` and `npm test` to rerun local checks. Production-mode builds use the public web configuration in `VITE_FIREBASE_CONFIG`. Keep secrets in server-only settings.
