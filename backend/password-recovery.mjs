// Recovery codes are separate from registration and authenticated password changes.
export function verifyRecoveryCode(records, email, code, now = Date.now()) {
  const key = `recovery:${email}`;
  const record = records.get(key);
  if (!record || record.purpose !== 'account-recovery') return false;
  if (record.expiresAt <= now || record.attempts >= 5) { records.delete(key); return false; }
  record.attempts = (record.attempts || 0) + 1;
  if (record.code !== code) {
    if (record.attempts >= 5) records.delete(key);
    return false;
  }
  records.delete(key);
  return true;
}
