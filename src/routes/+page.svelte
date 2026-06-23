<script>
	import { onMount } from 'svelte';

	let { data } = $props();

	// ── Client-side API call using App Bridge session token ────────────────────
	// This mirrors exactly what the scaffold does with useFetcher + authenticate.admin()
	// but for SvelteKit: we get the token from App Bridge, send it to our API route,
	// which validates it with decodeSessionToken() and calls Admin GraphQL.
	let products = $state([]);
	let productsLoading = $state(false);
	let productsError = $state(null);

	async function generateProduct() {
		productsLoading = true;
		productsError = null;

		try {
			// App Bridge global — automatically refreshes expired tokens
			const token = await window.shopify.idToken();

			const res = await fetch('/api/products?first=5', {
				headers: { Authorization: `Bearer ${token}` }
			});

			if (!res.ok) {
				const body = await res.json();
				throw new Error(body.error ?? `HTTP ${res.status}`);
			}

			const body = await res.json();
			products = body.products;

			// App Bridge toast — same API as `shopify.toast.show()` in React scaffold
			window.shopify.toast.show('Products loaded');
		} catch (err) {
			productsError = err.message;
		} finally {
			productsLoading = false;
		}
	}

	onMount(() => {
		if (data.shop) generateProduct();
	});
</script>

<svelte:head>
	<title>{data.shopName ?? 'Shopify App'}</title>
</svelte:head>

{#if data.needsShop}
	<!-- ── Install / login page (outside Shopify admin) ── -->
	<div style="display:flex;min-height:100vh;align-items:center;justify-content:center;background:#f6f6f7">
		<div style="background:white;border-radius:12px;padding:2.5rem 3rem;text-align:center;box-shadow:0 2px 8px rgba(0,0,0,.08);max-width:420px;width:100%">
			<div style="font-size:3rem;margin-bottom:1rem">🛍️</div>
			<h1 style="margin:0 0 .5rem;font-size:1.5rem;font-family:sans-serif">Install App</h1>
			<p style="color:#6d7175;margin:0 0 1.5rem;font-family:sans-serif">Enter your Shopify store domain.</p>
			<form method="GET" action="/auth" style="display:flex;flex-direction:column;gap:.75rem">
				<input
					name="shop"
					type="text"
					placeholder="your-store.myshopify.com"
					required
					pattern="^[a-zA-Z0-9][a-zA-Z0-9\-]*\.myshopify\.com$"
					style="padding:.625rem .875rem;border:1px solid #c9cccf;border-radius:8px;font-size:.9375rem"
				/>
				<button
					type="submit"
					style="padding:.625rem;background:#008060;color:white;border:none;border-radius:8px;font-size:.9375rem;font-weight:600;cursor:pointer"
				>Install</button>
			</form>
		</div>
	</div>
{:else}
	<!--
		App Home uses Polaris web components (<s-*>) — the same ones the
		React Router scaffold uses. They work in any framework.
		Docs: https://shopify.dev/docs/api/app-home/using-polaris-components
	-->
	<s-page heading="Shopify SvelteKit App">
		<!-- Primary action slot -->
		<s-button
			slot="primary-action"
			onclick={generateProduct}
			loading={productsLoading || undefined}
		>
			Load Products
		</s-button>

		<!-- ── Overview section ── -->
		<s-section heading="Store overview">
			<s-paragraph>
				Connected to <strong>{data.shopName}</strong> ({data.shop}).
				<br />
				Total products: <strong>{data.productCount ?? '—'}</strong> ·
				Active scopes: <s-text>{data.scopes || 'none'}</s-text>
			</s-paragraph>
		</s-section>

		<!-- ── Products section (from client-side API call) ── -->
		<s-section heading="Recent products">
			{#if productsError}
				<s-banner status="critical" title="Error loading products">
					<s-paragraph>{productsError}</s-paragraph>
				</s-banner>
			{:else if productsLoading}
				<s-paragraph>Loading…</s-paragraph>
			{:else if products.length === 0}
				<s-paragraph>No products found.</s-paragraph>
			{:else}
				<s-resource-list>
					{#each products as product (product.id)}
						<s-resource-item
							id={product.id}
							name={product.title}
							url="https://{data.shop}/admin/products/{product.id.split('/').pop()}"
						>
							<s-text slot="secondary">{product.price.amount} {product.price.currencyCode} · {product.inventory ?? 0} in stock · {product.status}</s-text>
						</s-resource-item>
					{/each}
				</s-resource-list>
			{/if}
		</s-section>

		<!-- ── Aside: template specs (mirrors the scaffold) ── -->
		<s-section slot="aside" heading="App template specs">
			<s-paragraph>
				<s-text>Framework: </s-text>
				<s-link href="https://kit.svelte.dev" target="_blank">SvelteKit</s-link>
			</s-paragraph>
			<s-paragraph>
				<s-text>Interface: </s-text>
				<s-link href="https://shopify.dev/docs/api/app-home/using-polaris-components" target="_blank">
					Polaris web components
				</s-link>
			</s-paragraph>
			<s-paragraph>
				<s-text>API: </s-text>
				<s-link href="https://shopify.dev/docs/api/admin-graphql" target="_blank">Admin GraphQL</s-link>
			</s-paragraph>
			<s-paragraph>
				<s-text>Database: </s-text>
				<s-link href="https://orm.drizzle.team" target="_blank">Drizzle ORM + PostgreSQL</s-link>
			</s-paragraph>
			<s-paragraph>
				<s-text>Auth: </s-text>
				<s-link href="https://shopify.dev/docs/apps/build/authentication-authorization" target="_blank">
					OAuth + session tokens
				</s-link>
			</s-paragraph>
		</s-section>

		<!-- ── Aside: next steps ── -->
		<s-section slot="aside" heading="Next steps">
			<s-unordered-list>
				<s-list-item>
					Add routes under <code>src/routes/api/</code> — use
					<code>getSessionFromToken()</code> + <code>adminGraphql()</code>
				</s-list-item>
				<s-list-item>
					<s-link href="https://shopify.dev/docs/apps/tools/graphiql-admin-api" target="_blank">
						Explore the Admin API with GraphiQL
					</s-link>
				</s-list-item>
				<s-list-item>
					<s-link href="https://shopify.dev/docs/apps/build/custom-data" target="_blank">
						Add metafields &amp; metaobjects
					</s-link>
				</s-list-item>
			</s-unordered-list>
		</s-section>
	</s-page>
{/if}
