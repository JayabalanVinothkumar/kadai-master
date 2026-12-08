# Set up the price Worker (about 5 minutes)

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
