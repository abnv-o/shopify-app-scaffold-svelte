# Shopify App Template — SvelteKit

A production-ready Shopify embedded app scaffold built with **SvelteKit**, **Drizzle ORM**, and **PostgreSQL**. The SvelteKit equivalent of Shopify's official [React Router template](https://github.com/Shopify/shopify-app-template-remix).

## What's included

- **OAuth 2.0** authorization code grant with CSRF (state) protection
- **HMAC verification** on OAuth callbacks and webhooks
- **Session token validation** for App Bridge authenticated API calls
- **PostgreSQL session storage** via Drizzle ORM (production-grade; no SQLite)
- **CSP headers** (`frame-ancestors`) for embedded app iframe security
- **App Bridge** initialized on every page — `window.shopify.idToken()`, toasts, navigation
- **Polaris web components** (`<s-page>`, `<s-button>`, `<s-section>` …) — same UI as the official scaffold
- **Admin GraphQL** helper — `adminGraphql(session, query, variables)`
- **Webhooks** — `app/uninstalled`, `app/scopes_update`, and GDPR stubs pre-wired
- **Install prompt** for opening the app outside of Shopify admin

## Tech stack

| Layer | Choice |
|---|---|
| Framework | [SvelteKit](https://kit.svelte.dev) |
| Shopify library | [`@shopify/shopify-api`](https://github.com/Shopify/shopify-api-js) |
| Database | PostgreSQL |
| ORM | [Drizzle ORM](https://orm.drizzle.team) |
| UI components | [Shopify Polaris web components](https://shopify.dev/docs/api/app-home/using-polaris-components) |

---

## Getting started

### Prerequisites

- [Node.js](https://nodejs.org) 18+
- [Shopify CLI](https://shopify.dev/docs/apps/tools/cli) — `npm install -g @shopify/cli`
- A [Shopify Partner account](https://partners.shopify.com) and a development store
- PostgreSQL (Docker or local)

### 1. Clone and install

```bash
git clone https://github.com/YOUR_USERNAME/shopify-sveltekit-template.git
cd shopify-sveltekit-template
npm install
```

### 2. Create a Shopify app

If you don't have an app yet, create one in the [Partners Dashboard](https://partners.shopify.com) or via CLI:

```bash
shopify app create
```

### 3. Configure environment variables

```bash
cp .env.example .env
```

Fill in `.env`:

```env
DATABASE_URL="postgres://root:mysecretpassword@localhost:5432/local"

SHOPIFY_API_KEY="your_client_id_from_partners_dashboard"
SHOPIFY_API_SECRET="your_client_secret_from_partners_dashboard"
SHOPIFY_APP_URL="https://your-tunnel-url.trycloudflare.com"
SCOPES="read_products,write_products"
```

> `SHOPIFY_APP_URL` is set automatically when you run `shopify app dev`. Leave the placeholder for now.

### 4. Start the database

```bash
# Use Docker (port 5433 to avoid conflicts)
docker compose up -d

# Push the schema
npm run db:push
```

### 5. Run the app

```bash
shopify app dev
```

This starts a Cloudflare tunnel, updates `shopify.app.toml` and your `.env` with the live URL, and opens the app in your development store.

> If you prefer to run SvelteKit directly during development:
> ```bash
> npm run dev
> ```

---

## Project structure

```
shopify-sveltekit-template/
├── shopify.app.toml              # Shopify CLI app config (scopes, webhooks, redirect URLs)
├── shopify.web.toml              # Tells Shopify CLI how to start the SvelteKit server
│
├── src/
│   ├── app.html                  # App Bridge CDN script + Inter font
│   ├── hooks.server.js           # CSP headers + session auth guard
│   │
│   ├── lib/server/
│   │   ├── shopify.js            # Shopify API init, session CRUD, HMAC helpers, adminGraphql()
│   │   └── db/
│   │       ├── index.js          # Drizzle client
│   │       └── schema.js         # task + shopify_sessions tables
│   │
│   └── routes/
│       ├── +layout.server.js     # Passes SHOPIFY_API_KEY to every page
│       ├── +layout.svelte        # Injects <meta name="shopify-api-key"> for App Bridge
│       ├── +page.server.js       # Session check + server-side Admin GraphQL call
│       ├── +page.svelte          # App Home UI (Polaris web components)
│       │
│       ├── auth/
│       │   ├── +server.js        # OAuth begin — redirects to Shopify authorize URL
│       │   ├── callback/+server.js  # OAuth callback — verifies HMAC, stores session
│       │   └── bounce/           # Session-token bounce page for re-auth inside iframe
│       │
│       ├── api/
│       │   └── products/+server.js  # Example: validates App Bridge token → Admin GraphQL
│       │
│       └── webhooks/+server.js   # app/uninstalled, app/scopes_update, GDPR webhooks
```

---

## How authentication works

```
Merchant opens app in Shopify admin
             │
             ▼
   /?shop=…&host=…
             │
             ├─ Session exists → render App Home
             │
             └─ No session → /auth/bounce
                       │
                       ▼         (top-level window redirect — breaks out of iframe)
                  /auth?shop=…
                       │
                       ▼
           Shopify OAuth authorize screen
                       │
                       ▼
              /auth/callback
           (verify HMAC + state,
            exchange code for token,
            store in PostgreSQL,
            register webhooks)
                       │
                       ▼
           Redirect → /?shop=…&host=…
```

---

## Calling the Shopify Admin API

### From a server route (SSR load)

```javascript
// src/routes/+page.server.js
import { shopify, loadSession, adminGraphql } from '$lib/server/shopify.js';

export async function load({ url }) {
  const shop = url.searchParams.get('shop');
  const session = await loadSession(shopify.session.getOfflineId(shop));

  const { data } = await adminGraphql(session, `{ shop { name } }`);
  return { shopName: data.shop.name };
}
```

### From the frontend via App Bridge token

```javascript
// Any +page.svelte or +page.js (client-side)
const token = await window.shopify.idToken();     // App Bridge JWT
const res = await fetch('/api/products', {
  headers: { Authorization: `Bearer ${token}` }
});
```

```javascript
// src/routes/api/products/+server.js
import { json } from '@sveltejs/kit';
import { getSessionFromToken, adminGraphql } from '$lib/server/shopify.js';

export async function GET({ request }) {
  const { session, error } = await getSessionFromToken(request);
  if (error) return json({ error }, { status: 401 });

  const { data } = await adminGraphql(session, `
    query { products(first: 10) { edges { node { id title } } } }
  `);
  return json(data);
}
```

---

## Adding webhooks

Register in `src/lib/server/shopify.js` (`WEBHOOK_TOPICS`) and declare in `shopify.app.toml`. Then handle in `src/routes/webhooks/+server.js`:

```javascript
case 'products/create':
  // payload is the verified, parsed webhook body
  console.log('Product created:', payload.id);
  break;
```

---

## Database scripts

```bash
npm run db:start       # Start PostgreSQL via Docker
npm run db:push        # Apply schema changes to the database
npm run db:generate    # Generate a migration file
npm run db:migrate     # Run pending migrations
npm run db:studio      # Open Drizzle Studio (visual DB browser)
```

---

## Comparison with the official React Router scaffold

This template is the SvelteKit equivalent of Shopify's [React Router template](https://github.com/Shopify/shopify-app-template-remix). It implements the same auth and webhook patterns using `@shopify/shopify-api` (the framework-agnostic library) instead of `@shopify/shopify-app-react-router`.

| | React Router scaffold | This template |
|---|---|---|
| Auth | `authenticate.admin(request)` (library-managed) | Manual OAuth + session hooks (explicit) |
| Session storage | Prisma + SQLite | Drizzle + PostgreSQL |
| App Bridge | `<AppProvider>` from `@shopify/app-bridge-react` | `<meta>` tag + CDN script |
| Admin GraphQL | `admin.graphql()` | `adminGraphql(session, query)` |
| UI | Polaris web components | Polaris web components (same) |
| Webhooks | `authenticate.webhook()` | Manual HMAC-SHA256 verification |

---

## Deploying

1. Set a production `DATABASE_URL` (e.g. Supabase, Neon, Railway)
2. Install an [adapter](https://svelte.dev/docs/kit/adapters) for your platform:
   ```bash
   # Node.js server
   npm install @sveltejs/adapter-node

   # Vercel
   npm install @sveltejs/adapter-vercel

   # Cloudflare Workers
   npm install @sveltejs/adapter-cloudflare
   ```
3. Update `vite.config.js` to use the new adapter
4. Deploy and run:
   ```bash
   shopify app deploy
   ```

---

## License

MIT
