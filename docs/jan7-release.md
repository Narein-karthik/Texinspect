# TexInspect | January 7 release checklist

**December 29, 2026 · Local candidate only.** The original checkout, remote branches, Firebase data, and deployed app are unchanged. The local integration branch is based on `505bac1`. Its source tree matches GitHub main at `6753b57` before integration. The histories differ because GitHub combined the configuration commits.

## Decisions

- Score all rolls together using their total area. An automatic result of 40.00 points per 100 square metres or less passes. The owning inspector can select **Pass**, **Fail**, or **Auto**. A manual decision survives later edits. Revisit override permissions as the user base grows.
- Keep the inspector's local changes on the device until sync succeeds. A final report edit needs server confirmation. Check the sync status before switching devices.
- Keep the existing signup policy under review. Signup still assigns the default factory. Confirm how each inspector is approved before adding more factories.

## Local results

| Check | Result |
| --- | --- |
| TypeScript and automated tests | Passed, 49 tests |
| Production and staging builds | Passed with synthetic settings. Each output contained only the intended test configuration. Vite warned about the main and HEIC bundles. |
| Photo storage and print | A real JPEG round trip passed using simulated storage. Print tests covered pending and failed images. |
| Firebase rules | The offline compiler accepted Firestore rules. It warned about cross-service Firestore lookups in Storage rules. Runtime access remains unverified. |
| Browser and emulator | The test browser could not reach the local page. The Firestore emulator could not open a local socket. |

## Before release

1. **Infrastructure** · Verify the isolated staging Firebase project, sign-in, bucket, billing, permissions and allowed browser origins. Use the [staging guide](staging-and-backfill.md) and the staging environment template. Rebuild with the correct environment before use. The local test bundles contain synthetic settings.
2. **Security** · Run the staging checks with synthetic accounts. Confirm inspector ownership, allowed factory-admin reads, rejected cross-factory reads, and legacy photo access. Verify the factory mapping and review a dry run against a backup before any production migration.
3. **Product** · Confirm the signup and approval flow. Test two rolls of 100 m by 40 in and 50 m by 60 in with eight total points. Logging and editing must both show 4.50. Select Fail, edit and reopen, then select Auto. The result should return to Pass.
4. **QA** · Log a defect and test photo offline. Reconnect and confirm exactly one report and one photo. Retry a failed upload. Open the report as an authorized admin and verify the JPEG appears in the exported A4 PDF. Confirm a missing image blocks printing.
5. **Delivery** · Confirm the hosting plan and domain routes, backups, rollback and handover. Approve the tested build and corresponding rules together before releasing.

Use `npm run lint` and `npm test` to rerun local checks. Production-mode builds use the public web configuration in `VITE_FIREBASE_CONFIG`. Keep secrets in server-only settings.
