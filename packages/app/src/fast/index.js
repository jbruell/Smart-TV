import {connect, disconnect, onConnectionChange, onMessage} from '../services/serverSocket';
import * as remoteControl from '../services/remoteControl';
import * as userDataSync from '../services/userDataSync';
import {api, reportCapabilities} from '../services/jellyfinApi';
import {exitApp} from '../utils/appLifecycle';
import {changeGuide, changeLibrary, createState, key, movieById, setPerson, setUserData, top} from './logic';
import {loadBoxes, loadDetails, loadGuide, loadMovies, loadPerson, restoreSession} from './session';
import {afterFrame, createSpeed} from './speed';
import {createView} from './view';

const HOUR = 60 * 60000;
const FIRST_GUIDE = 4 * HOUR;
const FULL_GUIDE = 36 * HOUR;
const GUIDE_KEPT = HOUR / 2;
const TICK_MS = 30000;
const QUIET_MS = 5000;
const REST_MS = 1000;

const KEY_NAMES = {
	13: 'OK', 37: 'LEFT', 38: 'UP', 39: 'RIGHT', 40: 'DOWN', 10009: 'RETURN', 27: 'RETURN', 8: 'RETURN',
	10182: 'EXIT', 458: 'GUIDE', 406: 'BLUE'
};
const nameOf = (code) => (code >= 48 && code <= 57 ? String(code - 48) : KEY_NAMES[code]);
const ARROWS = ['LEFT', 'UP', 'RIGHT', 'DOWN'];

const MENU_LAUNCHES = {Now: {type: 'now'}, Search: {type: 'search'}, Settings: {type: 'settings'}};

const closeOnBackOf = (settings) => {
	if (settings.hubEnabled === true) return false;
	return settings.exitConfirmation === false ? true : undefined;
};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const openPages = async ({root, openApp, user, settings}) => {
	const view = createView(root);
	const speed = createSpeed(root);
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

	// The styles are in rem and the full app may have scaled the page.
	document.documentElement.style.fontSize = '24px';
	try {
		guide = await loadGuide(startedAt, startedAt + FIRST_GUIDE);
	} catch (err) {
		console.warn('[fast] The guide did not load:', err);
		guideFailed = true;
	}
	const state = createState({now: Date.now(), ...guide, closeOnBack: closeOnBackOf(settings)});

	const draw = () => {
		if (!away) view.draw(state);
	};
	const atRest = async (ms = REST_MS) => {
		while (Date.now() - lastKeyAt < ms) await wait(ms);
	};

	// ---- data ----

	const loadFullGuide = async () => {
		const now = Date.now();
		const next = await loadGuide(now, now + FULL_GUIDE);
		guideAt = now;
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
			if (Date.now() - guideAt > GUIDE_KEPT) await loadFullGuide();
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
		unlisten();
		window.removeEventListener('keydown', onKeyDown, true); // eslint-disable-line no-use-before-define
		window.removeEventListener('keyup', onKeyUp, true); // eslint-disable-line no-use-before-define
		document.removeEventListener('visibilitychange', onVisibility); // eslint-disable-line no-use-before-define
		clearInterval(ticker); // eslint-disable-line no-use-before-define
		view.destroy();
		root.style.display = 'none';
		return openApp({});
	};
	// Anything can have changed in the full app: the account, its PIN, the settings, the titles.
	const checkAfterApp = async (launch) => {
		const session = await restoreSession({retry: true});
		if (away) return;
		if (session?.status && session.status !== 'ok') {
			await openAppForGood();
			return;
		}
		if (session?.user?.Id && user?.Id && session.user.Id !== user.Id) {
			window.location.reload();
			return;
		}
		if (session?.settings) state.closeOnBack = closeOnBackOf(session.settings);
		if (launch.type === 'play') await readTitle(launch.item.Id);
		else if (launch.type !== 'channel') await loadLibrary();
	};

	const handOff = async (launch) => {
		if (away) return;
		away = true;
		carried = held !== null;
		view.message('Opening', true);
		await new Promise(afterFrame);
		unlisten();
		let left = false;
		try {
			await openApp({
				launch,
				onExit: () => {
					if (left) return;
					left = true;
					show();
					checkAfterApp(launch).catch((err) => console.warn('[fast] The check after the app failed:', err));
				}
			});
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
			case 'menu':
				return handOff(MENU_LAUNCHES[command.name] || {type: 'library', name: command.name});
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
		if (!name || (repeated && !ARROWS.includes(name))) return;
		lastKeyAt = Date.now();
		speed.key();
		if (name === 'BLUE') speed.toggle();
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
	listen();
	refresh();
};

export const start = async ({root, openApp}) => {
	const session = await restoreSession();
	if (session.status === 'ok') {
		await openPages({root, openApp, ...session});
		return;
	}
	if (session.status !== 'login') {
		await openApp({});
		return;
	}
	await openApp({
		launch: {type: 'login'},
		onExit: async () => {
			const again = await restoreSession({retry: true}).catch(() => null);
			if (again?.status === 'ok') await openPages({root, openApp, ...again});
			else await openApp({});
		}
	});
};
