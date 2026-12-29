const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const absent = value => value === undefined || value === null || value === '';

/** Metadata only: never copy customer data or defect evidence into the plan. */
export function planFactoryBackfill(users, reports, { assignments = {}, trustExisting = false } = {}) {
  const actions = [], blockers = [], verified = new Map();
  const byUid = new Map(users.map(user => [user.id, user]));
  for (const [uid, factoryId] of Object.entries(assignments)) {
    if (!byUid.has(uid)) blockers.push({ kind: 'unknown-mapped-user', id: uid });
    if (!validId(factoryId)) blockers.push({ kind: 'invalid-mapped-factory', id: uid });
  }
  for (const user of users) {
    const explicit = Object.hasOwn(assignments, user.id) ? assignments[user.id] : undefined;
    const factory = explicit ?? (trustExisting && validId(user.factoryId) ? user.factoryId : undefined);
    if (!validId(factory) || (user.profileId !== undefined && user.profileId !== user.id)) {
      blockers.push({ kind: 'unverified-user', id: user.id, existingFactory: user.factoryId ?? null });
      continue;
    }
    if (!absent(user.factoryId) && user.factoryId !== factory) {
      blockers.push({ kind: 'user-factory-conflict', id: user.id, existingFactory: user.factoryId, intendedFactory: factory });
      continue;
    }
    verified.set(user.id, factory);
    if (absent(user.factoryId)) actions.push({ kind: 'user', id: user.id, factoryId: factory, updateTime: user.updateTime });
  }
  for (const report of reports) {
    const factory = verified.get(report.ownerId);
    if (!factory) { blockers.push({ kind: 'unverified-report-owner', id: report.id, ownerId: report.ownerId ?? null }); continue; }
    if (!absent(report.factoryId) && report.factoryId !== factory) {
      blockers.push({ kind: 'report-factory-conflict', id: report.id, ownerId: report.ownerId, existingFactory: report.factoryId, intendedFactory: factory });
      continue;
    }
    if (absent(report.factoryId)) actions.push({ kind: 'inspection', id: report.id, ownerId: report.ownerId, factoryId: factory, updateTime: report.updateTime });
  }
  return { counts: { users: users.length, inspections: reports.length, verifiedUsers: verified.size, updates: actions.length, blockers: blockers.length }, actions, blockers };
}
