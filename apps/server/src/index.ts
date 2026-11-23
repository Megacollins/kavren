import { startServer } from './app.ts';

const s = await startServer();
console.log(`kavren game server on :${s.port}`);
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => s.close().then(() => process.exit(0)));
