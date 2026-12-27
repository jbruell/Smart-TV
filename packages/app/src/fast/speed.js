const LIMIT = 500;

export const summary = (values) => {
	const sorted = values.slice().sort((a, b) => a - b);
	const at = (share) => (sorted.length ? sorted[Math.max(0, Math.ceil(sorted.length * share) - 1)] : 0);
	return {median: at(0.5), p95: at(0.95), worst: at(1), count: sorted.length};
};

const line = (name, values) => {
	const {median, p95, worst, count} = summary(values);
	return `${name}  median ${Math.round(median)}  p95 ${Math.round(p95)}  worst ${Math.round(worst)}  count ${count}`;
};

// Calls back once the next frame is on the screen.
export const afterFrame = (callback) => window.requestAnimationFrame(() => {
	if (!window.MessageChannel) {
		setTimeout(callback, 0);
		return;
	}
	const channel = new window.MessageChannel();
	channel.port1.onmessage = callback;
	channel.port2.postMessage(null);
});

// How long the start, a key, a page change and the way into the full app take, from the start of the key handler to
// the frame that shows the result. `now` counts from the start of the page load.
export const createSpeed = (root, {now = () => window.performance.now()} = {}) => {
	const times = {key: [], page: [], app: []};
	let start = 0;
	let pressed = 0;
	let box = null;

	const show = () => {
		if (box) box.textContent = [`start  ${Math.round(start)} ms`, line('key', times.key), line('page', times.page), line('app', times.app)].join('\n');
	};
	const measure = (name) => {
		const from = pressed;
		afterFrame(() => {
			times[name].push(now() - from);
			if (times[name].length > LIMIT) times[name].shift();
			show();
		});
	};

	return {
		started: () => afterFrame(() => {
			start = now();
			show();
		}),
		key: () => {
			pressed = now();
			measure('key');
		},
		page: () => measure('page'),
		app: () => measure('app'),
		toggle: () => {
			if (box) {
				root.removeChild(box);
				box = null;
				return;
			}
			box = document.createElement('div');
			box.setAttribute('data-speed', '');
			box.className = 'fast-speed';
			root.appendChild(box);
			show();
		}
	};
};
