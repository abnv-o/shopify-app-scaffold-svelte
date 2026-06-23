import { redirect, error } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { shopify, loadSession } from '$lib/server/shopify.js';

export async function load({ url }) {
	const shop = url.searchParams.get('shop');
	const host = url.searchParams.get('host');

	// No shop param → show a plain "install" prompt
	if (!shop) {
		return { needsShop: true, apiKey: env.SHOPIFY_API_KEY ?? '' };
	}

	// Validate shop domain
	if (!/^[a-zA-Z0-9][a-zA-Z0-9\-]*\.myshopify\.com$/.test(shop)) {
		throw error(400, 'Invalid shop domain');
	}

	// Load the offline session for this shop
	const sessionId = shopify.session.getOfflineId(shop);
	const session = await loadSession(sessionId);

	if (!session?.accessToken) {
		// No session → kick off OAuth (top-level redirect via bounce)
		redirect(302, `/auth/bounce?shop=${shop}&host=${host ?? ''}`);
	}

	// Fetch a quick summary from the Admin API to populate the dashboard
	let productCount = null;
	let shopName = shop;

	try {
		const res = await fetch(
			`https://${shop}/admin/api/2026-04/graphql.json`,
			{
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					'X-Shopify-Access-Token': session.accessToken
				},
				body: JSON.stringify({
					query: `{ shop { name } productsCount { count } }`
				})
			}
		);

		if (res.ok) {
			const { data } = await res.json();
			shopName = data?.shop?.name ?? shop;
			productCount = data?.productsCount?.count ?? null;
		}
	} catch (e) {
		console.error('Admin API fetch failed:', e);
	}

	return {
		shop,
		host,
		shopName,
		productCount,
		scopes: session.scope ?? '',
		apiKey: env.SHOPIFY_API_KEY ?? ''
	};
}
