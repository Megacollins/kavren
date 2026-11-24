import { redirect } from 'next/navigation';

// Online play lives in the lobby now; old links (and ?game=) still land in the right place.
export default async function OnlinePage({ searchParams }: { searchParams: Promise<{ game?: string }> }) {
  const { game } = await searchParams;
  redirect(game && /^(pool|chess|checkers|ludo)$/.test(game) ? `/home?game=${game}#online` : '/home#online');
}
