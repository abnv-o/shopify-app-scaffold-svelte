import { redirect, error } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';

/**
 * GET /auth?shop=my-store.myshopify.com
 *
 * Starts the Shopify OAuth authorization code grant flow.
 * This must be reached via a top-level browser navigation (not inside an iframe).
 */
export async function GET({ url, cookies }) {
	const shop = url.searchParams.get('shop');

	if (!shop) throw error(400, 'Missing required parameter: shop');

	// Validate shop domain format
	if (!/^[a-zA-Z0-9][a-zA-Z0-9\-]*\.myshopify\.com$/.test(shop)) {
		throw error(400, 'Invalid shop domain');
	}

	// Generate a random state value to prevent CSRF
	const state = crypto.randomUUID().replace(/-/g, '');

	cookies.set('shopify_oauth_state', state, {
		path: '/',
		httpOnly: true,
		secure: env.NODE_ENV === 'production',
		sameSite: 'lax',
		maxAge: 300 // 5 minutes
	});

	const redirectUri = `${env.SHOPIFY_APP_URL}/auth/callback`;

	const authUrl =
		`https://${shop}/admin/oauth/authorize?` +
		new URLSearchParams({
			client_id: env.SHOPIFY_API_KEY,
			scope: env.SCOPES ?? 'read_products',
			redirect_uri: redirectUri,
			state,
			'grant_options[]': ''
		}).toString();

	redirect(302, authUrl);
}
