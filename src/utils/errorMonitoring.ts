export function reportError(event: string, error: unknown) {
  const code = typeof error === 'object' && error !== null && 'code' in error
    ? String(error.code).slice(0, 80) : 'unknown';
  const safeCode = /^[a-z][a-z0-9_-]*(?:\/[a-z0-9_-]+)?$/.test(code) ? code : 'unknown';
  // Deliberately exclude error messages, payloads, tokens, user IDs and email addresses.
  console.error(JSON.stringify({ level: 'error', event, code: safeCode, timestamp: new Date().toISOString() }));
}
