// const ALLOWED_HOSTS = [
// 	'commodoreballroom.com',
// 	'rickshawtheatre.com',
// 	'foxcabaret.com',
// 	// ...all your venue domains
// ];

const CORS_HEADERS = {
	'Access-Control-Allow-Origin': '*',
	'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
	'Access-Control-Allow-Headers': 'Content-Type',
};

function getTargetFromRequest(request) {
	const url = new URL(request.url);
	const queryTarget = url.searchParams.get('url');
	if (queryTarget) {
		return queryTarget;
	}

	if (request.method === 'POST') {
		return request.json().then((body) => body?.url ?? null);
	}

	return Promise.resolve(null);
}

export default {
	async fetch(request) {
		if (request.method === 'OPTIONS') {
			return new Response(null, { status: 204, headers: CORS_HEADERS });
		}

		const target = await getTargetFromRequest(request);
		if (!target) {
			return new Response('missing target url', { status: 400, headers: CORS_HEADERS });
		}

		// const targetUrl = new URL(target);
		// if (!ALLOWED_HOSTS.some(h => targetUrl.hostname.endsWith(h))) {
		// 	return new Response('host not allowed', { status: 403, headers: CORS_HEADERS });
		// }

		const upstream = await fetch(target, {
			headers: {
				'User-Agent': 'Mozilla/5.0 (compatible; PNWEventsBot/1.0)',
				Accept: 'text/html,application/xhtml+xml,application/json',
			},
		});

		return new Response(upstream.body, {
			status: upstream.status,
			headers: {
				'Content-Type': upstream.headers.get('Content-Type') ?? 'text/html',
				'Cache-Control': 'public, max-age=300',
				...CORS_HEADERS,
			},
		});
	},
};
