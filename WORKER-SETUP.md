# The price Worker

Deployed by Cloudflare from this repository as `kadai-master` (see `wrangler.jsonc`), with the `LISTS` storage and
`AI` binding. Every push to `main` redeploys it. The one manual step is the password:

1. Cloudflare → Workers & Pages → **kadai-master** → **Settings → Variables and Secrets → Add** → type **Secret**,
   name `KADAI_KEY`, a long password of your choice → **Deploy**.
2. In the app: **Settings → Price Worker** → `https://kadai-master.vinoth-jey.workers.dev` and the password → **Test connection**.

## Setting it up by hand instead

The app works without it (typed prices, eBon PDF). With it you also get automatic prices and the AI relay.

1. Cloudflare dashboard → **Workers & Pages** → **Create** → **Worker**. Name it `kadai`, deploy the sample.
2. **Edit code**: delete everything, paste all of [`worker/worker.js`](worker/worker.js), **Deploy**.
3. Worker → **Settings → Variables and Secrets** → add a **Secret** `KADAI_KEY` with a long password of your choice.
4. For the shared list: **Storage & Databases → KV → Create namespace** `kadai-lists`. Then Worker →
   **Settings → Bindings → Add → KV namespace**, variable name `LISTS`, namespace `kadai-lists`.
5. Optional: **Settings → Bindings → Add → Workers AI**, variable name `AI` (for Cloudflare AI photo reading).
6. Optional secrets: `GROQ_KEY`, `MISTRAL_KEY`, `OPENROUTER_KEY`.
7. In the app: **Settings → Price Worker** → paste the `https://kadai.<you>.workers.dev` address and the password → **Test connection**.

The Cloudflare Llama vision model needs a one-time licence confirmation. If Cloudflare AI answers with an
"agree" error, open `/agree` once with the password header (or accept it in the Workers AI playground).
