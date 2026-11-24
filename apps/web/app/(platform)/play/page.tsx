import { redirect } from 'next/navigation';

// The game list lives in the lobby now.
export default function PlayHub() {
  redirect('/home');
}
