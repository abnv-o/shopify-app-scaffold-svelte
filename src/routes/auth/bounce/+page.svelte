<script>
	import { page } from '$app/stores';

	const shop = $page.url.searchParams.get('shop') ?? '';
	const returnTo = $page.url.searchParams.get('return_to') ?? '/';
</script>

<svelte:head>
	<!--
		App Bridge session-token bounce page.
		App Bridge detects the `shopify-reload` query param and performs a top-level
		redirect to the value of that param, which breaks out of the iframe and
		starts the OAuth flow at the top level.
	-->
	<meta name="shopify-api-key" content={$page.data.apiKey} />
</svelte:head>

<p style="font-family: sans-serif; text-align: center; margin-top: 4rem; color: #666;">
	Authenticating…
</p>
