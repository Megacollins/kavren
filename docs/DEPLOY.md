# Deploying Kavren

| Piece | Where | Notes |
|---|---|---|
| Website | Vercel project `kavren` → https://kavren-alpha.vercel.app | root directory `apps/web`; env `NEXT_PUBLIC_GAME_SERVER` |
| Game server | Railway project `kavren`, service `kavren-server` → https://kavren-server-production.up.railway.app | Docker build, `RAILWAY_DOCKERFILE_PATH=apps/server/Dockerfile` |
| Database | Neon project `kavren` (Postgres) | shared by any server host, so moving the server loses no data |
| Tournament contract | X Layer `0x50827ac5376454271c14acccc1407ae2406d73e6` | see `contracts/deployments/196.json` |

Only **one** game server may run at a time: it is the tournament organizer.

## Server environment variables

| Name | Value |
|---|---|
| `DATABASE_URL` | Neon connection string (the `NEON_DATABASE_URL` line in `apps/server/.env`) |
| `TOURNAMENTS_ADDRESS` | `0x50827ac5376454271c14acccc1407ae2406d73e6` |
| `LEAGUE_ADDRESS` | `0x66df9164f8ba428860a1697181b9eb0237f8181e` |
| `LEAGUE_AUTO` | `1` opens the four weekly leagues every Monday 00:00 UTC |
| `ORGANIZER_KEY` | from `apps/server/.env` (secret: never paste in chat or commit) |
| `ADMIN_TOKEN` | from `apps/server/.env` (secret) |
| `CHAIN_RPC` | `https://rpc.xlayer.tech` |
| `WEB_ORIGIN` | `https://kavren-alpha.vercel.app` |
| `PORT` | set by the host |

## Routine deploys

```
npx @railway/cli@latest up --service kavren-server --detach   # game server
vercel deploy --prod                                            # website (from the repo root)
```

## Switching the game server from Railway to Render (when the Railway trial ends, about 2026-12-24)

1. Push the repo to GitHub (private is fine). Secrets stay out: `.env*` files are git-ignored.
2. Render dashboard → **New Web Service** → connect the repo.
   - Language: **Docker** · Dockerfile path: `apps/server/Dockerfile` · Docker build context: `.` (repo root)
   - Instance type: **Free** · Health check path: `/health`
   - Environment: every variable in the table above (not `PORT`).
3. Wait for the deploy, then open `https://<render-service>.onrender.com/health` → `{"ok":true}` and
   `/api/tournaments/config` → `"enabled": true`.
4. **Stop the Railway service** (Railway → kavren-server → Settings → remove or sleep), so only one organizer runs.
5. Point the website at Render and redeploy it:
   ```
   vercel env rm NEXT_PUBLIC_GAME_SERVER production --yes
   vercel env add NEXT_PUBLIC_GAME_SERVER production     # paste https://<render-service>.onrender.com
   vercel deploy --prod
   ```
6. Check https://kavren-alpha.vercel.app: pick a name, open a game against a circuit, open `/tournaments`.

Render's free instance sleeps after 15 minutes without traffic and takes about a minute to wake; open the
site a minute before a demo. Live games in progress are lost on a restart; accounts, ratings, history and
tournaments are in Neon and on chain.

## Recovering a tournament record

If a server ever starts with an empty database, re-create each on-chain tournament's record from its seed
(accepted only if `keccak256(seed)` matches the on-chain commitment):

```
POST /api/admin/tournaments/<id>/import   Authorization: Bearer <ADMIN_TOKEN>
{ "seed": "0x…", "createTx": "0x…" }
```

The seeds are kept in the database; back up the Neon project before deleting anything.
