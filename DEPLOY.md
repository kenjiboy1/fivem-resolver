# fivem-resolver — Hosting & Cloudflare Handleiding

Deze app bestaat uit twee delen:
1. **Frontend** (`dist/`) — de website (React + Vite).
2. **Backend** (`server.ts` / `dist-server/server.js`) — haalt live alle ~31.000+ FiveM/RedM servers van Cfx.re op, doet reverse DNS & IP-hosting lookup en proxiet server-iconen (`/api/*`).

> **Belangrijk voor Cloudflare:** Cloudflare Workers / Pages kan alleen statische bestanden (`dist/`) hosten zonder Node.js `dns`-support. De live `/api/*` backend moet dus op een **Node.js-hosting** draaien. Je hebt hieronder 3 simpele opties:

---

## Optie 1: Eigen hosting / VPS / Pterodactyl / Railway / Render + Cloudflare ervoor (Aanbevolen)

Dit werkt direct 100% met alle live data, inclusief Cloudflare SSL, DDoS-bescherming en je eigen domein.

### Met Node.js hosting (VPS, cPanel Node, Pterodactyl, Railway, Render)
1. Upload en pak `fivem-resolver-hosting.zip` uit op je server (of push naar GitHub).
2. Installeer packages en bouw (als je `dist/` en `dist-server/` nog niet hebt):
   ```bash
   npm install
   npm run build:all
   ```
3. Start de server:
   - **Node 18 / 20 / 22 (aanbevolen):**
     ```bash
     npm run start:prod
     ```
   - **Node 22.6+ / 23+ (direct TypeScript):**
     ```bash
     NODE_ENV=production node server.ts
     ```
4. Optionele omgevingsvariabelen (`.env`):
   - `PORT=3000` (standaard `3000`)
   - `TRUST_PROXY=1` (zet aan als je achter Cloudflare / Nginx / Railway / Render draait)
5. Zet in **Cloudflare DNS** een A/CNAME-record naar je server (oranje wolkje = aan voor SSL & DDoS-bescherming).

### Met Docker (Coolify, Portainer, VPS, Fly.io)
```bash
docker build -t fivem-resolver .
docker run -d -p 3000:3000 -e TRUST_PROXY=1 --name fivem-resolver fivem-resolver
```

---

## Optie 2: Cloudflare Tunnel (`cloudflared`) — Zonder poorten openzetten

Draai de app op je VPS of thuisserver met `npm run start:prod` of Docker, en koppel hem veilig via een Cloudflare Tunnel:
```bash
cloudflared tunnel --url http://localhost:3000
```
Cloudflare geeft je direct een veilige `https://` URL (of koppel je eigen domein in het Cloudflare Zero Trust dashboard).

---

## Optie 3: Frontend op Cloudflare Workers Static Assets + Backend op aparte Node-host

`wrangler.toml` staat nu direct goed ingesteld voor **Cloudflare Workers Static Assets** (`npx wrangler deploy` met `[assets] directory = "./dist"`).

1. Zet eerst de backend (Optie 1) online, bijvoorbeeld op `https://api.jouwdomein.nl` met:
   ```env
   ALLOWED_ORIGIN=https://fivem-resolver.<jouw-subdomain>.workers.dev
   TRUST_PROXY=1
   ```
2. Stel in Cloudflare (Workers & Pages -> Build settings) in:
   - **Build command:** `npm run build`
   - **Deploy command:** `npx wrangler deploy`
   - **Environment variable:** `VITE_API_BASE=https://api.jouwdomein.nl`
3. Voor **Cloudflare Pages** handmatig via Wrangler CLI:
   ```bash
   VITE_API_BASE=https://api.jouwdomein.nl npm run build
   npx wrangler pages deploy dist --project-name=fivem-resolver
   ```
