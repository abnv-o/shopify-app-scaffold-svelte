import { env } from '$env/dynamic/private';
import { redirect } from '@sveltejs/kit';

/**
 * The session-token bounce page.
 *
 * When the embedded app needs to OAuth but we're inside an iframe, a normal
 * server-side redirect won't break out of the frame. Instead we render a tiny
 * HTML page that loads App Bridge. App Bridge detects the `shopify-reload`
 * query param and does a top-level window redirect automatically.
 *
 * Flow:
 *   hooks.server.js detects no session
 *     → redirect to /auth/bounce?shop=…&shopify-reload=/auth?shop=…
 *   App Bridge loads and sees shopify-reload
 *     → top-level redirect to /auth?shop=…
 *   /auth starts OAuth at the top level (outside iframe)
 */
export async function load({ url }) {
	const shop = url.searchParams.get('shop');
	const host = url.searchParams.get('host') ?? '';

	// If there's no shopify-reload param yet, add it so App Bridge can act
	if (!url.searchParams.has('shopify-reload') && shop) {
		const authUrl = `/auth?shop=${shop}`;
		redirect(
			302,
			`/auth/bounce?shop=${shop}&host=${host}&shopify-reload=${encodeURIComponent(authUrl)}`
		);
	}

	return {
		apiKey: env.SHOPIFY_API_KEY ?? ''
	};
}
