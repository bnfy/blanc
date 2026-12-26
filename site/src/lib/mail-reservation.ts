// Same rules as the mail Worker's checkLocalPart. The Worker decides whether
// a well-formed name is reserved or already belongs to someone.
export function validName(value: string) {
  return /^[a-z0-9_-][a-z0-9_.-]{1,30}[a-z0-9_-]$/.test(value)
    && !value.includes('..') && value.replace(/[._-]/g, '').length >= 3;
}

export const nameHint = 'Use 3–32 characters with at least three letters or digits. Dashes, underscores and single dots are OK. Keep dots away from the ends.';

// A short, single-use handoff between two pages in the same tab. It is
// optional: the reservation form also works when storage is unavailable.
const prefillKey = 'blancmail-reservation-name';
export function rememberName(localPart: string) {
  try {
    sessionStorage.setItem(prefillKey, JSON.stringify({ localPart, expires: Date.now() + 60_000 }));
  } catch { /* The visitor can enter it again. */ }
}

export function takeName(): string {
  try {
    const raw = sessionStorage.getItem(prefillKey);
    if (!raw) return '';
    sessionStorage.removeItem(prefillKey);
    const { localPart, expires } = JSON.parse(raw);
    if (expires > Date.now() && typeof localPart === 'string' && validName(localPart)) return localPart;
  } catch { /* Treat missing or invalid data as a direct visit. */ }
  return '';
}
