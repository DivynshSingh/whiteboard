export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    try {
      return crypto.randomUUID();
    } catch {
      // Fallback if randomUUID fails
    }
  }
  return 'id-' + Math.random().toString(36).substring(2, 10) + '-' + Date.now().toString(36);
}
