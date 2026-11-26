// The server keeps a tournament 'open' until the organizer starts or cancels it, but entries stop at
// registration_ends (the contract enforces it). Show that state honestly instead of "open".
export function withLiveStatus<T extends { status: string; registration_ends: string }>(t: T): T {
  return t.status === 'open' && Date.parse(t.registration_ends) <= Date.now() ? { ...t, status: 'closed' } : t;
}
