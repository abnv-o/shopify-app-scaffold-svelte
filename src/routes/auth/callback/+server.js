import { redirect, error } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { shopify, verifyOAuthHmac, storeSession, registerWebhooks } from '$lib/server/shopify.js';

/**
 * GET /auth/callback
 *
 * Handles the OAuth callback from Shopify.
 * Verifies HMAC + state, exchanges the code for an access token,
 * persists the offline session, registers webhooks, then redirects home.
 */
export async function GET({ url, cookies }) {
	const params = url.searchParams;
	const shop = params.get('shop');
	const code = params.get('code');
	const state = params.get('state');
	const host = params.get('host') ?? '';

	if (!shop || !code || !state) throw error(400, 'Missing OAuth callback parameters');

	// ── Verify state (CSRF protection) ────────────────────────────────────────
	const savedState = cookies.get('shopify_oauth_state');
	if (!savedState || state !== savedState) {
		throw error(403, 'OAuth state mismatch — possible CSRF attack');
	}
	cookies.delete('shopify_oauth_state', { path: '/' });

	// ── Verify HMAC ───────────────────────────────────────────────────────────
	if (!verifyOAuthHmac(params)) {
		throw error(403, 'HMAC validation failed');
	}

	// ── Exchange authorization code for access token ──────────────────────────
	const tokenRes = await fetch(`https://${shop}/admin/oauth/access_token`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({
			client_id: env.SHOPIFY_API_KEY,
			client_secret: env.SHOPIFY_API_SECRET,
			code
		})
	});

	if (!tokenRes.ok) {
		const text = await tokenRes.text();
		console.error('Shopify token exchange failed:', text);
		throw error(500, 'Failed to obtain access token from Shopify');
	}

	const { access_token, scope } = await tokenRes.json();

	// ── Persist offline session ───────────────────────────────────────────────
	const sessionId = shopify.session.getOfflineId(shop);

	await storeSession({
		id: sessionId,
		shop,
		state,
		isOnline: false,
		scope,
		accessToken: access_token,
		expires: null,
		userId: null
	});

	// ── Register webhooks ─────────────────────────────────────────────────────
	await registerWebhooks(shop, access_token);

	// ── Redirect back into the app ────────────────────────────────────────────
	redirect(302, `/?shop=${shop}&host=${host}`);
}
