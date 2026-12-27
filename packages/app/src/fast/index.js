import {connect, disconnect, onConnectionChange, onMessage} from '../services/serverSocket';
import * as remoteControl from '../services/remoteControl';
import * as userDataSync from '../services/userDataSync';
import {api, reportCapabilities} from '../services/jellyfinApi';
import {exitApp} from '../utils/appLifecycle';
import {FOLLOW, changeGuide, changeLibrary, createState, key, movieById, noGuide, setPerson, setUserData, top} from './logic';
import {loadBoxes, loadDetails, loadGuide, loadMovies, loadPerson, restoreSession} from './session';
import {afterFrame, createSpeed} from './speed';
import {createView, showConnecting} from './view';

const HOUR = 60 * 60000;
const FIRST_GUIDE = 4 * HOUR;
const FULL_GUIDE = 36 * HOUR;
const GUIDE_KEPT = HOUR / 2;
const EMPTY_GUIDE_KEPT = 60000;
const TICK_MS = 30000;
const QUIET_MS = 5000;
const REST_MS = 1000;
// How long BLUE and 0 wait for the second press.
const ASK_MS = 700;

const KEY_NAMES = {
	13: 'OK', 37: 'LEFT', 38: 'UP', 39: 'RIGHT', 40: 'DOWN', 10009: 'RETURN', 27: 'RETURN', 8: 'RETURN',
	10182: 'EXIT', 458: 'GUIDE', 457: 'INFO', 403: 'RED', 404: 'GREEN', 405: 'YELLOW', 406: 'BLUE', 427: 'CHUP', 428: 'CHDN'
};
const nameOf = (code) => (code >= 48 && code <= 57 ? String(code - 48) : KEY_NAMES[code]);
const ARROWS = ['LEFT', 'UP', 'RIGHT', 'DOWN'];

const MENU_LAUNCHES = {Search: {type: 'search'}, Settings: {type: 'settings'}};

const closeOnBackOf = (settings) => {
	if (settings.hubEnabled === true) return false;
	return settings.exitConfirmation === false ? true : undefined;
};

const choicesOf = (settings) => ({
	follow: Array.isArray(settings.fastFollow) ? settings.fastFollow : FOLLOW,
	onePoster: settings.fastCollections !== 'each'
});

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Until the pages or the full app show. RETURN and EXIT work before the server has answered.
const waitAt = (root) => {
	// The styles are in rem and the full app may have scaled the page.
	document.documentElement.style.fontSize = '24px';
	let hide = showConnecting(root);
	const onKeyDown = (e) => {
		if (!['RETURN', 'EXIT'].includes(nameOf(e.keyCode))) return;
		e.preventDefault();
		e.stopImmediatePropagation();
		if (!e.repeat) exitApp();
	};
	window.addEventListener('keydown', onKeyDown, true);
	return () => {
		window.removeEventListener('keydown', onKeyDown, true);
		hide?.();
		hide = null;
	};
};

const openPages = async ({root, openApp, user, settings, stopWaiting, smartHub, readTile}) => {
	const startedAt = Date.now();
	let guide = {channels: [], programs: {}};
	let guideAt = 0;
	let guideFailed = false;
	let boxesLoaded = false;
	let loading = false;
	let away = false;
	let lastKeyAt = 0;
	// The key that is down, and whether its press belongs to the page it was made on.
	let held = null;
	let carried = false;
	let stopListening = [];
	// The Smart Hub tile that still has to open, and the way to close the full app for it.
	let tile = null;
	let closeApp = null;
	// The last launch after which the server could not be asked about the account.
	let unchecked = null;
	// The page of the full app that opens unless another key comes.
	let waiting = null;

	const onTile = (e) => {
		tile = e.detail;
		if (!away) openTile(); // eslint-disable-line no-use-before-define
		else closeApp?.();
	};
	const readFirstTile = (e) => {
		tile = e.detail;
	};
	if (readTile) {
		window.addEventListener('moonfin:deepLink', readFirstTile);
		smartHub?.handleDeepLink();
		window.removeEventListener('moonfin:deepLink', readFirstTile);
	}
	try {
		// A tile opens its title without the wait for the guide, which loads behind it.
		if (!tile) guide = await loadGuide(startedAt, startedAt + FIRST_GUIDE);
	} catch (err) {
		console.warn('[fast] The guide did not load:', err);
		guideFailed = true;
	}
	stopWaiting();
	const view = createView(root, {isHeld: () => held !== null});
	const speed = createSpeed(root);
	const state = createState({now: Date.now(), ...guide, closeOnBack: closeOnBackOf(settings), ...choicesOf(settings)});

	const draw = () => {
		if (!away) view.draw(state);
	};
	const atRest = async (ms = REST_MS) => {
		while (Date.now() - lastKeyAt < ms) await wait(ms);
	};

	const stopWaitingLaunch = () => {
		clearTimeout(waiting);
		waiting = null;
	};

	// ---- data ----

	const loadFullGuide = async () => {
		const now = Date.now();
		const next = await loadGuide(now, now + FULL_GUIDE);
		guideAt = next.channels.length ? now : 0;
		await atRest();
		state.now = Date.now();
		changeGuide(state, next);
		draw();
	};
	const loadLibrary = async () => {
		const movies = await loadMovies();
		await atRest();
		changeLibrary(state, {movies});
		draw();
	};
	// Loads what is missing or old, the most useful first.
	const refresh = async () => {
		if (loading) return;
		loading = true;
		try {
			if (unchecked) await checkAfterApp(unchecked); // eslint-disable-line no-use-before-define
			if (Date.now() - guideAt >= (noGuide(state) ? EMPTY_GUIDE_KEPT : GUIDE_KEPT)) await loadFullGuide();
			if (!state.movies.length) await loadLibrary();
			if (!boxesLoaded) {
				await atRest();
				const boxes = await loadBoxes();
				await atRest();
				boxesLoaded = true;
				changeLibrary(state, {boxes});
				draw();
			}
		} catch (err) {
			console.warn('[fast] Loading failed, trying again later:', err);
		} finally {
			loading = false;
		}
	};

	const readTitle = async (id) => {
		const details = await loadDetails(id);
		changeLibrary(state, {details: {...state.details, [id]: details}});
		if (details.raw?.UserData) setUserData(state, id, details.raw.UserData);
		draw();
	};
	const openTitle = (id) => {
		if (!state.details[id]) readTitle(id).catch((err) => console.warn('[fast] The title did not load:', err));
	};
	const openPerson = async (id) => {
		try {
			setPerson(state, id, await loadPerson(id));
			draw();
		} catch (err) {
			console.warn('[fast] The person did not load:', err);
			view.message('The titles did not load');
		}
	};
	// The page already shows the new mark, so only a refusal changes it again.
	const mark = async (request, id, before) => {
		try {
			await request;
		} catch (err) {
			console.warn('[fast] The server refused the mark:', err);
			setUserData(state, id, before);
			draw();
			if (!away) view.message('That did not work. Try again.');
		}
	};

	// ---- the full app ----

	const listen = () => {
		stopListening = [
			onMessage((message) => {
				if (message?.MessageType !== 'UserDataChanged' || (message.Data?.UserId && message.Data.UserId !== user?.Id)) return;
				const changed = (message.Data?.UserDataList || []).filter((entry) => movieById(state, entry.ItemId));
				changed.forEach((entry) => setUserData(state, entry.ItemId, entry));
				if (changed.length) draw();
			}),
			onConnectionChange((open) => {
				if (open) reportCapabilities({unlessRecent: true});
			}),
			// The full app puts its own controls here and takes them away when it closes.
			remoteControl.setAppControls(controls) // eslint-disable-line no-use-before-define
		];
		remoteControl.bindTo(onMessage);
		connect();
	};
	const unlisten = () => {
		stopListening.forEach((stop) => stop?.());
		stopListening = [];
		remoteControl.reset();
		userDataSync.reset();
		disconnect();
	};

	const show = () => {
		away = false;
		document.documentElement.style.fontSize = '24px';
		root.style.display = '';
		state.now = Date.now();
		listen();
		view.message('');
		draw();
	};
	const openAppForGood = () => {
		away = true;
		stopWaitingLaunch();
		unlisten();
		window.removeEventListener('keydown', onKeyDown, true); // eslint-disable-line no-use-before-define
		window.removeEventListener('keyup', onKeyUp, true); // eslint-disable-line no-use-before-define
		document.removeEventListener('visibilitychange', onVisibility); // eslint-disable-line no-use-before-define
		window.removeEventListener('moonfin:deepLink', onTile);
		if (smartHub) window.removeEventListener('appcontrol', smartHub.handleDeepLink);
		clearInterval(ticker); // eslint-disable-line no-use-before-define
		view.destroy();
		root.style.display = 'none';
		return openApp({});
	};
	// Anything can have changed in the full app: the account, its PIN, the settings, the titles.
	const checkAfterApp = async (launch) => {
		const session = await restoreSession({retry: true});
		if (away) return;
		const offline = session?.status === 'offline';
		unchecked = offline ? launch : null;
		if (session?.status && session.status !== 'ok' && !offline) {
			await openAppForGood();
			return;
		}
		if (session?.user?.Id && user?.Id && session.user.Id !== user.Id) {
			window.location.reload();
			return;
		}
		if (offline) return;
		if (session?.settings) {
			state.closeOnBack = closeOnBackOf(session.settings);
			changeLibrary(state, choicesOf(session.settings));
			draw();
		}
		if (launch.type === 'play') await readTitle(launch.item.Id);
		else if (launch.type !== 'channel') await loadLibrary();
	};

	const handOff = async (launch) => {
		if (away) return;
		away = true;
		stopWaitingLaunch();
		state.asked = '';
		carried = held !== null;
		view.message('Opening', true);
		await new Promise(afterFrame);
		unlisten();
		let left = false;
		let unmount;
		const onExit = () => {
			if (left) return;
			left = true;
			closeApp = null;
			show();
			if (tile) openTile(); // eslint-disable-line no-use-before-define
			else checkAfterApp(launch).catch((err) => console.warn('[fast] The check after the app failed:', err));
		};
		try {
			unmount = await openApp({launch, onExit});
		} catch (err) {
			console.error('[fast] The full app did not open:', err);
			left = true;
			show();
			view.message('That did not open. Try again.');
			return;
		}
		if (left) return;
		root.style.display = 'none';
		if (launch.type !== 'remote') speed.app();
		closeApp = () => {
			unmount();
			onExit();
		};
		if (tile) closeApp();
	};
	const openTile = () => {
		const launch = {type: 'tile', tile};
		tile = null;
		return handOff(launch);
	};

	const run = (command, before) => {
		switch (command.type) {
			case 'channel':
				return handOff({type: 'channel', channel: command.channel, lineup: command.lineup});
			case 'play':
				return handOff({
					type: 'play', item: command.movie.raw, resume: command.resume,
					options: command.resume ? undefined : {startPositionTicks: 0}
				});
			case 'menu': {
				const launch = () => handOff(MENU_LAUNCHES[command.name] || {type: 'library', name: command.name});
				if (!state.asked) return launch();
				waiting = setTimeout(launch, ASK_MS);
				return null;
			}
			case 'title':
				return openTitle(command.id);
			case 'person':
				return openPerson(command.id);
			case 'watched':
				return mark(api.setWatched(command.id, command.value), command.id, {Played: before.played, PlaybackPositionTicks: before.ticks});
			case 'favourite':
				return mark(api.setFavorite(command.id, command.value), command.id, {IsFavorite: !command.value});
			default:
				return exitApp();
		}
	};

	// ---- keys ----

	const press = (name, fromRemote) => {
		stopWaitingLaunch();
		const page = top(state);
		const movie = page.type === 'title' ? movieById(state, page.id) : null;
		state.now = Date.now();
		const command = key(state, name);
		view.draw(state);
		view.message(state.message);
		if (top(state) !== page) speed.page();
		// Another client pressing back never closes the app on the viewer.
		if (command && !(command.type === 'exit' && fromRemote)) run(command, movie);
	};
	const onKeyDown = (e) => {
		const code = e.keyCode;
		const repeated = e.repeat || held === code;
		if (away) {
			if (carried && held === code) {
				e.preventDefault();
				e.stopImmediatePropagation();
			} else {
				held = code;
				carried = false;
			}
			return;
		}
		e.preventDefault();
		e.stopImmediatePropagation();
		held = code;
		const name = nameOf(code);
		if (repeated && !ARROWS.includes(name)) return;
		if (!name || name === 'INFO') {
			if (waiting) view.message('');
			stopWaitingLaunch();
			state.asked = '';
		}
		if (!name) return;
		lastKeyAt = Date.now();
		speed.key();
		if (name === 'INFO') speed.toggle();
		else press(name, e.fromRemote);
	};
	const onKeyUp = (e) => {
		if (e.keyCode === held) {
			held = null;
			carried = false;
		}
		if (!away) e.stopImmediatePropagation();
	};
	const onVisibility = () => {
		held = null;
		if (document.hidden) {
			stopWaitingLaunch();
			state.asked = '';
		}
		if (document.hidden || away) return;
		state.now = Date.now();
		draw();
		refresh();
	};

	const openRemote = (name) => (...args) => {
		if (away || document.hidden) return false;
		handOff({type: 'remote', name, args});
		return true;
	};
	const controls = {current: {
		playYouTube: openRemote('playYouTube'),
		playItems: openRemote('playItems'),
		goToSearch: openRemote('goToSearch'),
		goHome: () => press('EXIT'),
		showMessage: (text, header) => view.message([header, text].filter(Boolean).join(': ')),
		queueItems: () => {},
		notifyInteraction: () => {},
		wakeScreensaver: () => false
	}};

	view.draw(state);
	if (guideFailed) view.message('The guide did not load. Trying again.');
	speed.started();
	window.addEventListener('keydown', onKeyDown, true);
	window.addEventListener('keyup', onKeyUp, true);
	document.addEventListener('visibilitychange', onVisibility);
	const ticker = setInterval(() => {
		if (away || document.hidden || Date.now() - lastKeyAt < QUIET_MS) return;
		state.now = Date.now();
		changeGuide(state);
		draw();
		refresh();
	}, TICK_MS);
	window.addEventListener('moonfin:deepLink', onTile);
	if (smartHub) window.addEventListener('appcontrol', smartHub.handleDeepLink);
	listen();
	if (tile) openTile();
	refresh();
};

const begin = async ({root, openApp, smartHubLoaded, retry = false}) => {
	const stopWaiting = waitAt(root);
	try {
		const session = await restoreSession({retry});
		if (session.status === 'ok') {
			// After a sign-in the full app has already opened the tile of the start.
			await openPages({root, openApp, ...session, stopWaiting, smartHub: await smartHubLoaded, readTile: !retry});
		} else if (session.status === 'login' && !retry) {
			await openApp({
				launch: {type: 'login'},
				onExit: () => begin({root, openApp, smartHubLoaded, retry: true}).catch((err) => {
					console.warn('[fast] The fast pages failed after the sign-in:', err);
					return openApp({});
				})
			});
		} else await openApp({});
	} finally {
		stopWaiting();
	}
};

export const start = ({root, openApp}) => begin({
	root, openApp, smartHubLoaded: import('@moonfin/platform-tizen/smarthub').catch(() => null)
});
