import { json, error } from '@sveltejs/kit';
import { verifyWebhookHmac, deleteSession, getSessionsByShop, shopify } from '$lib/server/shopify.js';
import { db } from '$lib/server/db/index.js';
import { sessions } from '$lib/server/db/schema.js';
import { eq } from 'drizzle-orm';

/**
 * POST /webhooks
 *
 * Central webhook receiver.
 * Shopify sends all webhook topics here; we fan out based on x-shopify-topic.
 */
export async function POST({ request }) {
	const hmacHeader = request.headers.get('x-shopify-hmac-sha256');
	const topic = request.headers.get('x-shopify-topic');
	const shop = request.headers.get('x-shopify-shop-domain');

	if (!hmacHeader || !topic || !shop) {
		throw error(400, 'Missing required Shopify webhook headers');
	}

	const rawBody = await request.text();

	if (!verifyWebhookHmac(rawBody, hmacHeader)) {
		throw error(401, 'Webhook HMAC verification failed');
	}

	const payload = JSON.parse(rawBody);

	switch (topic) {
		case 'app/uninstalled':
			await handleAppUninstalled(shop);
			break;

		case 'app/scopes_update':
			// Shopify sends this when scopes change (merchant grants/revokes).
			// Update the stored scope so our session reflects what's actually granted.
			await handleScopesUpdate(shop, payload);
			break;

		case 'customers/data_request':
			// GDPR: merchant requests customer data export — implement before going public
			console.log('[webhook] customers/data_request', shop);
			break;

		case 'customers/redact':
			// GDPR: merchant requests customer data deletion — implement before going public
			console.log('[webhook] customers/redact', shop, payload);
			break;

		case 'shop/redact':
			// GDPR: delete all shop data 48h after uninstall — implement before going public
			console.log('[webhook] shop/redact', shop);
			break;

		default:
			console.log(`[webhook] unhandled topic: ${topic}`, shop);
	}

	return json({ ok: true });
}

async function handleAppUninstalled(shop) {
	const shopSessions = await getSessionsByShop(shop);
	await Promise.all(shopSessions.map((s) => deleteSession(s.id)));
	console.log(`[webhook] app/uninstalled — cleared ${shopSessions.length} sessions for ${shop}`);
}

async function handleScopesUpdate(shop, payload) {
	// payload.current is an array of the now-granted scopes
	const currentScopes = Array.isArray(payload.current)
		? payload.current.join(',')
		: String(payload.current ?? '');

	const sessionId = shopify.session.getOfflineId(shop);
	await db
		.update(sessions)
		.set({ scope: currentScopes })
		.where(eq(sessions.id, sessionId));

	console.log(`[webhook] app/scopes_update — ${shop} scopes updated to: ${currentScopes}`);
}
