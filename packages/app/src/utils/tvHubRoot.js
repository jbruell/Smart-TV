// The rules App.js follows for the TV hub, kept apart so they can be tested without a screen.
// The hub itself and its data live in views/TVHub and services/tvHub.

// The hub is the root only while the setting is on and it has not failed to render this session.
export const hubIsRoot = (settings, hubFailed) => settings?.hubEnabled === true && !hubFailed;

// A refusal of the stored sign-in, as opposed to a server that could not be reached.
export const isAuthRejection = (err) => {
	const status = err?.status || err?.response?.status;
	return status === 401 || status === 403;
};

// Every start of a TV channel passes here. Hiding a row is presentation, this is the protection.
export const channelStartAllowed = ({kidsMode, gateActive}) => !kidsMode && !gateActive;

// What a relaunch of the running app does. Playback on screen is never interrupted, a page that
// never left goes to the root, and a return from elsewhere runs the full relaunch steps.
export const relaunchAction = ({hidden, playing}) => {
	if (hidden) return 'full';
	return playing ? 'none' : 'root';
};

export const COLD_START_WINDOW_MS = 5000;
export const MERGE_WINDOW_MS = 1000;

// Drops a relaunch in the first seconds after a cold start, which already shows the root, and
// merges relaunches that arrive close together.
export const createRelaunchFilter = (coldStartAt) => {
	let last = -Infinity;
	return (now) => {
		if (now - coldStartAt < COLD_START_WINDOW_MS) return false;
		if (now - last < MERGE_WINDOW_MS) return false;
		last = now;
		return true;
	};
};

// YouTube escapes every filter of the app, so it is offered only to a profile with no restriction
// at all. In the shell the account can't be asked, so the mark from its last check decides, and
// a missing mark counts as restricted.
export const profileUnrestricted = ({kidsMode, pinEnabled, user, blockedRatings}) => Boolean(
	!kidsMode && !pinEnabled && user?.Id &&
	!(user.Policy?.AccessSchedules?.length) &&
	user.Policy?.MaxParentalRating == null &&
	!(user.Policy?.BlockedTags?.length) &&
	!(blockedRatings?.length)
);

const MARK_KEY = 'moonfin_hubUnrestricted';

export const saveUnrestrictedMark = (userId, unrestricted, storage = window.localStorage) => {
	try {
		storage.setItem(MARK_KEY, JSON.stringify({userId, unrestricted: unrestricted === true}));
	} catch {
		// Without the mark the shell keeps YouTube locked, which is the safe side.
	}
};

export const readUnrestrictedMark = (userId, storage = window.localStorage) => {
	try {
		const mark = JSON.parse(storage.getItem(MARK_KEY) || 'null');
		return Boolean(userId && mark && mark.userId === userId && mark.unrestricted === true);
	} catch {
		return false;
	}
};

export const youTubeAllowed = ({kidsMode, shell, unrestrictedMark}) => !kidsMode && (!shell || unrestrictedMark);

// Render failures of the hub, for the line in Settings: one this session, and how many cold starts
// in a row ended in one. A start where the hub drew resets the count. No setting changes.
const FAILURES_KEY = 'moonfin_hubFailures';
let failedThisSession = false;
let countedThisSession = false;

const readFailures = (storage) => {
	try {
		return Math.max(0, parseInt(storage.getItem(FAILURES_KEY), 10) || 0);
	} catch {
		return 0;
	}
};

export const noteHubFailure = (storage = window.localStorage) => {
	failedThisSession = true;
	if (countedThisSession) return;
	countedThisSession = true;
	try {
		storage.setItem(FAILURES_KEY, String(readFailures(storage) + 1));
	} catch {
		// Without storage only this session's failure shows.
	}
};

export const noteHubRendered = (storage = window.localStorage) => {
	if (failedThisSession) return;
	try {
		storage.removeItem(FAILURES_KEY);
	} catch {
		// Nothing to reset.
	}
};

// The Settings line, or null while the hub works.
export const hubFailureInfo = (storage = window.localStorage) => {
	const inRow = readFailures(storage);
	if (!failedThisSession && inRow < 2) return null;
	return {thisSession: failedThisSession, inRow};
};

export const resetHubFailuresForTest = () => {
	failedThisSession = false;
	countedThisSession = false;
};
