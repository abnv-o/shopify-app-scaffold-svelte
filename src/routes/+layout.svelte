<script>
	import favicon from '$lib/assets/favicon.svg';

	let { data, children } = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<!--
		Required for App Bridge to initialize. Must be present on every page.
		App Bridge reads this meta tag to know which app it's running for,
		then automatically handles session tokens, navigation, and Admin API calls.
	-->
	{#if data.shopifyApiKey}
		<meta name="shopify-api-key" content={data.shopifyApiKey} />
	{/if}
</svelte:head>

{@render children()}
