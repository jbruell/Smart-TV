const WATCH_HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com'];
const SHORT_HOSTS = ['youtu.be'];

// Exactly 11 characters, whatever punctuation the shared text puts after them.
const VIDEO_ID = '([\\w-]{11})(?![\\w-])';
const QUERY_ID = new RegExp('^' + VIDEO_ID);
const SHORT_PATH = new RegExp('^\\/' + VIDEO_ID);
const VIDEO_PATH = new RegExp('^\\/(?:shorts|live|embed|v)\\/' + VIDEO_ID);

const queryParam = (query, name) => {
	const match = query.match(new RegExp('[?&]' + name + '=([^&]*)'));
	return match ? match[1] : null;
};

// 90, 90s, 1m30s or 1h2m3s.
const toSeconds = (value) => {
	const match = (value || '').match(/^[0-9hms]*/)[0].match(/^(?:(\d{1,6})h)?(?:(\d{1,6})m)?(?:(\d{1,6})s?)?$/);
	return match ? (Number(match[1] || 0) * 3600) + (Number(match[2] || 0) * 60) + Number(match[3] || 0) : 0;
};

const parseUrl = (url) => {
	const [, host, path, query = ''] = url.match(/^https?:\/\/([^/?#]+)([^?#]*)(\?[^#]*)?/i) || [];
	if (!host) return null;

	let match = null;
	if (SHORT_HOSTS.indexOf(host.toLowerCase()) >= 0) {
		match = path.match(SHORT_PATH);
	} else if (WATCH_HOSTS.indexOf(host.toLowerCase()) >= 0) {
		match = /^\/watch\/?$/.test(path) ? (queryParam(query, 'v') || '').match(QUERY_ID) : path.match(VIDEO_PATH);
	}
	if (!match) return null;
	const videoId = match[1];

	return {videoId, startSeconds: toSeconds(queryParam(query, 't') || queryParam(query, 'start'))};
};

// The first YouTube video linked anywhere in a piece of shared text.
export const parseYouTubeLink = (text) => {
	const urls = String(text || '').match(/https?:\/\/[^\s<>"']+/gi) || [];
	for (let i = 0; i < urls.length; i++) {
		const link = parseUrl(urls[i]);
		if (link) return link;
	}
	return null;
};
