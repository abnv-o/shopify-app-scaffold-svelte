import { env } from '$env/dynamic/private';

/**
 * Expose SHOPIFY_API_KEY to every page's data so the layout can inject the
 * App Bridge <meta> tag. This is required for App Bridge to initialize.
 */
export async function load() {
	return {
		shopifyApiKey: env.SHOPIFY_API_KEY ?? ''
	};
}
