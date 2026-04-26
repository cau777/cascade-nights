// const ALLOWED_HOSTS = [
// 	'commodoreballroom.com',
// 	'rickshawtheatre.com',
// 	'foxcabaret.com',
// 	// ...all your venue domains
// ];

export default {
	async fetch(request) {
		const url = new URL(request.url);
		const target = url.searchParams.get('url');
		if (!target) return new Response('missing ?url=', { status: 400 });

		// const targetUrl = new URL(target);
		// if (!ALLOWED_HOSTS.some(h => targetUrl.hostname.endsWith(h))) {
		// 	return new Response('host not allowed', { status: 403 });
		// }

		const upstream = await fetch(target, {
			headers: {
				'User-Agent': 'Mozilla/5.0 (compatible; PNWEventsBot/1.0)',
				'Accept': 'text/html,application/xhtml+xml',
			},
		});

		return new Response(upstream.body, {
			status: upstream.status,
			headers: {
				'Content-Type': upstream.headers.get('Content-Type') ?? 'text/html',
				'Access-Control-Allow-Origin': '*',
				'Cache-Control': 'public, max-age=300',
			},
		});
	},
};
