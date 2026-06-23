import '@shopify/shopify-api/adapters/node';
import { shopifyApi, ApiVersion } from '@shopify/shopify-api';
import { createHmac, timingSafeEqual } from 'crypto';
import { env } from '$env/dynamic/private';
import { db } from './db/index.js';
import { sessions } from './db/schema.js';
import { eq } from 'drizzle-orm';

// ── Lazy singleton ────────────────────────────────────────────────────────────
// shopifyApi() validates credentials immediately, so we initialize lazily at
// runtime (not at build time when env vars may be absent).
let _shopify = null;

export function getShopify() {
	if (_shopify) return _shopify;
	_shopify = shopifyApi({
		apiKey: env.SHOPIFY_API_KEY ?? '',
		apiSecretKey: env.SHOPIFY_API_SECRET ?? '',
		scopes: (env.SCOPES ?? 'read_products').split(','),
		hostName: (env.SHOPIFY_APP_URL ?? 'localhost').replace(/^https?:\/\//, ''),
		apiVersion: ApiVersion.April26,
		isEmbeddedApp: true
	});
	return _shopify;
}

// Convenience export — use getShopify() in code that runs at request time
export const shopify = {
	get session() {
		return getShopify().session;
	},
	get clients() {
		return getShopify().clients;
	},
	get auth() {
		return getShopify().auth;
	}
};

// ─── Session storage (Drizzle / PostgreSQL) ───────────────────────────────────

export async function storeSession(data) {
	await db
		.insert(sessions)
		.values(data)
		.onConflictDoUpdate({ target: sessions.id, set: data });
}

export async function loadSession(id) {
	const [row] = await db.select().from(sessions).where(eq(sessions.id, id));
	return row ?? null;
}

export async function deleteSession(id) {
	await db.delete(sessions).where(eq(sessions.id, id));
}

export async function getSessionsByShop(shop) {
	return db.select().from(sessions).where(eq(sessions.shop, shop));
}

// ─── HMAC helpers ─────────────────────────────────────────────────────────────

/**
 * Verifies the HMAC signature on an OAuth callback request.
 * Mutates nothing; returns a boolean.
 */
export function verifyOAuthHmac(searchParams) {
	const secret = env.SHOPIFY_API_SECRET ?? '';
	const hmac = searchParams.get('hmac') ?? '';

	// Shopify signs the raw (already URL-decoded) key=value pairs.
	// Do NOT re-encode them — that would corrupt values like the base64 `host` param.
	const pairs = [];
	for (const [key, value] of searchParams.entries()) {
		if (key !== 'hmac') pairs.push(`${key}=${value}`);
	}
	pairs.sort();
	const message = pairs.join('&');

	const expected = createHmac('sha256', secret).update(message).digest('hex');

	try {
		return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(hmac, 'hex'));
	} catch {
		return false;
	}
}

/**
 * Verifies the HMAC on an incoming webhook POST body.
 */
export function verifyWebhookHmac(rawBody, hmacHeader) {
	const secret = env.SHOPIFY_API_SECRET ?? '';
	const expected = createHmac('sha256', secret).update(rawBody).digest('base64');
	try {
		return timingSafeEqual(Buffer.from(expected), Buffer.from(hmacHeader));
	} catch {
		return false;
	}
}

// ─── Session token validation (for API routes called by App Bridge) ───────────

/**
 * Validates the App Bridge JWT session token sent in the Authorization header
 * and returns the corresponding offline access token from the DB.
 *
 * Usage in any +server.js:
 *   import { getSessionFromToken } from '$lib/server/shopify.js';
 *   const { session, error } = await getSessionFromToken(request);
 *   if (error) return json({ error }, { status: 401 });
 *
 * App Bridge automatically sends the token as: Authorization: Bearer <jwt>
 */
export async function getSessionFromToken(request) {
	const authHeader = request.headers.get('authorization') ?? '';
	const token = authHeader.replace(/^Bearer\s+/i, '');

	if (!token) return { session: null, error: 'Missing Authorization header' };

	try {
		// Verifies signature, expiry, and issuer using our API secret
		const payload = await getShopify().session.decodeSessionToken(token);

		// payload.dest is the shop URL e.g. "https://my-store.myshopify.com"
		const shop = payload.dest.replace(/^https?:\/\//, '');
		const sessionId = getShopify().session.getOfflineId(shop);
		const session = await loadSession(sessionId);

		if (!session?.accessToken) {
			return { session: null, error: 'No active session for this shop' };
		}

		return { session, error: null };
	} catch (err) {
		return { session: null, error: `Invalid session token: ${err.message}` };
	}
}

// ─── Admin GraphQL helper ─────────────────────────────────────────────────────

/**
 * Runs a GraphQL query against the Shopify Admin API using a stored session.
 * Returns { data, errors }.
 *
 * Usage:
 *   const { data, errors } = await adminGraphql(session, `{ shop { name } }`);
 */
export async function adminGraphql(session, query, variables = {}) {
	const res = await fetch(
		`https://${session.shop}/admin/api/${ApiVersion.April26}/graphql.json`,
		{
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'X-Shopify-Access-Token': session.accessToken
			},
			body: JSON.stringify({ query, variables })
		}
	);

	if (!res.ok) {
		throw new Error(`Admin GraphQL HTTP ${res.status}: ${await res.text()}`);
	}

	return res.json();
}

// ─── Webhook registration ─────────────────────────────────────────────────────

const WEBHOOK_TOPICS = [
	{ topic: 'app/uninstalled', address: '/webhooks/app/uninstalled' },
	{ topic: 'app/scopes_update', address: '/webhooks/app/scopes_update' },
	{ topic: 'customers/data_request', address: '/webhooks/customers/data_request' },
	{ topic: 'customers/redact', address: '/webhooks/customers/redact' },
	{ topic: 'shop/redact', address: '/webhooks/shop/redact' }
];

export async function registerWebhooks(shop, accessToken) {
	const appUrl = env.SHOPIFY_APP_URL ?? '';
	await Promise.allSettled(
		WEBHOOK_TOPICS.map(({ topic, address }) =>
			fetch(`https://${shop}/admin/api/${ApiVersion.April26}/webhooks.json`, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					'X-Shopify-Access-Token': accessToken
				},
				body: JSON.stringify({
					webhook: { topic, address: `${appUrl}${address}`, format: 'json' }
				})
			})
		)
	);
}
