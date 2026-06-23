import { env } from '$env/dynamic/private';
import { loadSession, shopify } from '$lib/server/shopify.js';
import { redirect } from '@sveltejs/kit';

const PUBLIC_PATHS = ['/auth', '/auth/callback', '/auth/bounce', '/webhooks'];

function isPublicPath(pathname) {
	return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + '/'));
}

export async function handle({ event, resolve }) {
	const { pathname, searchParams } = event.url;

	// ── CSP for embedded apps ────────────────────────────────────────────────
	// Must allow framing by Shopify admin. We set this on every response.
	const shop = searchParams.get('shop');

	const response = await resolve(event);

	// Remove X-Frame-Options (Shopify admin embeds via iframe)
	response.headers.delete('x-frame-options');

	if (shop && /^[a-zA-Z0-9][a-zA-Z0-9\-]*\.myshopify\.com$/.test(shop)) {
		response.headers.set(
			'Content-Security-Policy',
			`frame-ancestors https://${shop} https://admin.shopify.com;`
		);
	} else {
		response.headers.set('Content-Security-Policy', `frame-ancestors 'none';`);
	}

	// ── Auth guard ───────────────────────────────────────────────────────────
	// Skip for public paths (OAuth routes, webhooks)
	if (isPublicPath(pathname)) return response;

	// Skip for non-HTML requests (JS/CSS/images, API routes handled in +server.js)
	const accept = event.request.headers.get('accept') ?? '';
	if (!accept.includes('text/html')) return response;

	// Validate session for page navigations
	if (shop) {
		const sessionId = shopify.session.getOfflineId(shop);
		const session = await loadSession(sessionId);

		if (!session?.accessToken) {
			// No valid session → send to OAuth
			// If we're in an iframe, we need the bounce page (top-level redirect)
			const isBounce = searchParams.get('shopify-reload');
			if (!isBounce) {
				redirect(302, `/auth/bounce?shop=${shop}&host=${searchParams.get('host') ?? ''}&return_to=${encodeURIComponent(event.url.pathname + event.url.search)}`);
			}
		}
	}

	return response;
}

// Expose session data to page loads via event.locals
export async function handleFetch({ request, fetch }) {
	return fetch(request);
}
