/* global tizen */
// The few system calls the TV hub needs: start YouTube, step aside for it, and hear a relaunch.
// Only the public Tizen application API is used. App ids come from the installed app list,
// because the YouTube id differs between firmware versions.

const YOUTUBE_LEGACY_ID = '111299001912';

const hasTizenApp = () => typeof tizen !== 'undefined' && Boolean(tizen.application);

// The plain YouTube app, not YouTube Kids or Music, whose names also contain the word.
export const pickYouTubeId = (apps) => {
	const list = Array.isArray(apps) ? apps : [];
	const exact = list.find((app) => String(app?.name || '').trim().toLowerCase() === 'youtube');
	if (exact) return exact.id;
	const legacy = list.find((app) => String(app?.id || '').indexOf(YOUTUBE_LEGACY_ID) === 0);
	return legacy ? legacy.id : null;
};

const POLL_MS = 200;
const DISCOVERY_TIMEOUT_MS = 5000;
const LAUNCH_TIMEOUT_MS = 10000;

// Waits for one Tizen callback. Settles once: on the callback, on cancellation (polled), on a
// throw, or on the timeout, so a callback that never comes cannot hang the caller. Late
// callbacks after settling are ignored.
const waitFor = (start, fallback, cancelled, timeoutMs) => new Promise((resolve) => {
	let done = false;
	let poll = null;
	let limit = null;
	const finish = (value) => {
		if (done) return;
		done = true;
		clearInterval(poll);
		clearTimeout(limit);
		resolve(value);
	};
	poll = setInterval(() => {
		if (cancelled()) finish(fallback);
	}, POLL_MS);
	limit = setTimeout(() => finish(fallback), timeoutMs);
	try {
		start(finish);
	} catch {
		finish(fallback);
	}
});

// Resolves true once YouTube started, false if it could not or the caller cancelled.
// isCancelled is an optional zero-argument predicate; a throwing predicate counts as cancelled.
// Once cancelled, no launch is started, and the app does not hide itself. A launch already
// handed to the OS cannot be taken back: YouTube can still come to the front, and the call
// then resolves false without hiding the app. The app hides itself after a successful,
// uncancelled launch, as the launcher does, so Back in YouTube can come back to it.
export const launchYouTube = async (isCancelled) => {
	const cancelled = () => {
		if (typeof isCancelled !== 'function') return false;
		try {
			return Boolean(isCancelled());
		} catch {
			return true;
		}
	};
	if (!hasTizenApp() || cancelled()) return false;
	const apps = await waitFor(
		(done) => tizen.application.getAppsInfo(done, () => done([])),
		[], cancelled, DISCOVERY_TIMEOUT_MS
	);
	if (cancelled()) return false;
	// An empty list, as when the app list is refused, falls back to the id older firmware uses.
	const id = pickYouTubeId(apps) || YOUTUBE_LEGACY_ID;
	const started = await waitFor(
		(done) => tizen.application.launch(id, () => done(true), () => done(false)),
		false, cancelled, LAUNCH_TIMEOUT_MS
	);
	if (!started || cancelled()) return false;
	try {
		tizen.application.getCurrentApplication().hide();
	} catch {
		// YouTube is in front either way.
	}
	return true;
};

// An appcontrol without a Smart Hub payload is a relaunch: a tile press or a trigger launch.
// One with a payload is a deep link, which smarthub.js handles.
const hasPayload = () => {
	try {
		const requested = tizen.application.getCurrentApplication().getRequestedAppControl();
		const data = requested?.appControl?.data || [];
		return data.some((entry) => entry.key === 'PAYLOAD');
	} catch {
		return false;
	}
};

export const onRelaunch = (handler) => {
	if (!hasTizenApp() || typeof window === 'undefined') return () => {};
	const listener = () => {
		if (!hasPayload()) handler();
	};
	window.addEventListener('appcontrol', listener);
	return () => window.removeEventListener('appcontrol', listener);
};
