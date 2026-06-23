import { json } from '@sveltejs/kit';
import { getSessionFromToken, adminGraphql } from '$lib/server/shopify.js';

const PRODUCTS_QUERY = `
  query GetProducts($first: Int!) {
    products(first: $first) {
      edges {
        node {
          id
          title
          status
          totalInventory
          featuredImage {
            url
            altText
          }
          priceRangeV2 {
            minVariantPrice {
              amount
              currencyCode
            }
          }
        }
      }
    }
  }
`;

/**
 * GET /api/products
 *
 * Called from the frontend with an App Bridge session token:
 *   const token = await shopify.idToken();
 *   const res = await fetch('/api/products?first=10', {
 *     headers: { Authorization: `Bearer ${token}` }
 *   });
 *
 * Flow:
 *   1. Validate the JWT session token (verifies signature + expiry)
 *   2. Look up the offline access token for this shop from the DB
 *   3. Use the access token to query the Shopify Admin GraphQL API
 *   4. Return the result to the frontend
 */
export async function GET({ request, url }) {
	// 1. Validate App Bridge session token
	const { session, error } = await getSessionFromToken(request);
	if (error) return json({ error }, { status: 401 });

	const first = Math.min(parseInt(url.searchParams.get('first') ?? '10'), 250);

	// 2. Query Admin GraphQL API using the stored offline access token
	const { data, errors } = await adminGraphql(session, PRODUCTS_QUERY, { first });

	if (errors?.length) {
		return json({ error: errors[0].message }, { status: 422 });
	}

	const products = data.products.edges.map(({ node }) => ({
		id: node.id,
		title: node.title,
		status: node.status,
		inventory: node.totalInventory,
		image: node.featuredImage?.url ?? null,
		price: node.priceRangeV2.minVariantPrice
	}));

	return json({ products });
}
