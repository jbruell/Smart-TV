import {connect, disconnect, onConnectionChange, onMessage} from '../services/serverSocket';
import * as remoteControl from '../services/remoteControl';
import * as userDataSync from '../services/userDataSync';
import {api, reportCapabilities} from '../services/jellyfinApi';
import {exitApp} from '../utils/appLifecycle';
import {
	changeGuide, changeLibrary, changeUserData, createState, dueNotice, key, movieById, noGuide, overKey, sectionOf, setPerson, setUserData,
	showBar, takeAnswer, takeNumber, takePlayer, takeSettings, top
} from './logic';
import {loadActors, loadBoxes, loadDetails, loadGuide, loadMovies, loadPerson, loadShow, loadShows, restoreSession, saveSettings} from './session';
import {afterFrame, createSpeed} from './speed';
import {createOver, createStartScreen, createView, showConnecting} from './view';

const HOUR = 60 * 60000;
const FIRST_GUIDE = 4 * HOUR;
const FULL_GUIDE = 36 * HOUR;
const GUIDE_KEPT = HOUR / 2;
const EMPTY_GUIDE_KEPT = 60000;
const TICK_MS = 30000;
const QUIET_MS = 5000;
const REST_MS = 1000;
const REST_CHECK_MS = 100;
const NUMBER_MS = 1500;
// The lists that a page shows.
const LISTS = {movies: ['movies'], shows: ['shows'], anime: ['shows'], search: ['movies', 'shows', 'actors']};

const KEY_NAMES = {
	13: 'OK', 37: 'LEFT', 38: 'UP', 39: 'RIGHT', 40: 'DOWN', 10009: 'RETURN', 27: 'RETURN', 8: 'RETURN',
	10182: 'EXIT', 458: 'GUIDE', 457: 'INFO', 403: 'RED', 404: 'GREEN', 405: 'YELLOW', 406: 'BLUE', 427: 'CHUP', 428: 'CHDN'
};
const nameOf = (code) => (code >= 48 && code <= 57 ? String(code - 48) : KEY_NAMES[code]);
const ARROWS = ['LEFT', 'UP', 'RIGHT', 'DOWN'];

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
	// The player of the full app while it is open, and what this page draws over it.
	let player = null;
	let over = null;
	let taken = null;
	let barTimer = null;
	let numberTimer = null;
	// The last launch that got a start screen.
	let started = null;
	let shownError = null;
	let stopListening = [];
	// The Smart Hub tile that still has to open, and the way to close the full app for it.
	let tile = null;
	let closeApp = null;
	// The last launch after which the server could not be asked about the account.
	let unchecked = null;
	// The settings as they are in the storage, and the last save.
	let stored = settings;
	let saving = Promise.resolve();
	let saveFailed = false;
	// The loads that run now, by list, and the turn of the last answer that is shown, by list or title.
	const loads = {};
	const shownTurns = {};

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
	const state = createState({now: Date.now(), ...guide, settings});

	const draw = () => {
		if (!away) view.draw(state);
		else over?.draw(state);
	};
	const isResting = () => Date.now() - lastKeyAt >= REST_MS;
	const atRest = async () => {
		while (!isResting()) await wait(REST_MS);
	};
	const listsOfPage = () => LISTS[sectionOf(state)] || [];
	const isMissing = (name) => !state[name] || state.failed[name];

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
	const loaders = {
		movies: async () => ({movies: await loadMovies()}),
		shows: loadShows,
		actors: async () => ({actors: await loadActors(atRest)})
	};
	const loadNow = async (name) => {
		const turn = ++state.turns;
		const take = (answer) => {
			// An older answer never replaces a newer one.
			if (turn < shownTurns[name]) return;
			shownTurns[name] = turn;
			takeAnswer(state, turn, answer);
		};
		try {
			const answer = await loaders[name](async (late) => {
				await atRest();
				take(late);
				draw();
			});
			// A page that waits for the list gets it at once.
			while (!isResting() && !listsOfPage().includes(name)) await wait(REST_CHECK_MS);
			state.failed[name] = false;
			take(answer);
		} catch (err) {
			console.warn(`[fast] The ${name} did not load, trying again later:`, err);
			state.failed[name] = true;
		}
		loads[name] = null;
		draw();
	};
	// One request at a time for each list. With `again` a new one follows the one that runs.
	const load = (name, again) => {
		if (loads[name]) return again ? loads[name].then(() => load(name)) : loads[name];
		loads[name] = loadNow(name);
		return loads[name];
	};
	const attempt = async (step) => {
		try {
			await step();
		} catch (err) {
			console.warn('[fast] Loading failed, trying again later:', err);
		}
	};
	// Loads what is missing or old, the most useful first.
	const refresh = async () => {
		if (loading) return;
		loading = true;
		if (unchecked && !away) await attempt(() => checkAfterApp(unchecked)); // eslint-disable-line no-use-before-define
		if (Date.now() - guideAt >= (noGuide(state) ? EMPTY_GUIDE_KEPT : GUIDE_KEPT)) await attempt(loadFullGuide);
		if (away) {
			loading = false;
			return;
		}
		for (const name of ['movies', 'shows']) {
			if (isMissing(name)) await atRest();
			if (isMissing(name)) await load(name);
		}
		if (!boxesLoaded) {
			await attempt(async () => {
				await atRest();
				const boxes = await loadBoxes();
				await atRest();
				boxesLoaded = true;
				changeLibrary(state, {boxes});
				draw();
			});
		}
		if (state.failed.actors) load('actors');
		loading = false;
	};

	const readTitle = async (id) => {
		const turn = ++state.turns;
		const isShow = movieById(state, id)?.series;
		try {
			const details = await (isShow ? loadShow(id) : loadDetails(id));
			if (turn < shownTurns[id]) return;
			shownTurns[id] = turn;
			takeAnswer(state, turn, {details: {...state.details, [id]: details}}, details.raw?.UserData && {[id]: details.raw.UserData});
			draw();
		} catch (err) {
			console.warn('[fast] The title did not load:', err);
			if (isShow && !away && top(state).id === id) view.message('The episodes did not load');
		}
	};
	const openTitle = (id) => {
		// The episodes of a show can be new since the last visit.
		if (!state.details[id] || movieById(state, id)?.series) readTitle(id);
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
		// Until the server has taken the mark, it is newer than every answer.
		const news = state.news[state.news.length - 1];
		news.turn = Infinity;
		try {
			await request;
			news.turn = ++state.turns;
			if (before.Played !== undefined && movieById(state, id)?.series) await readTitle(id);
		} catch (err) {
			console.warn('[fast] The server refused the mark:', err);
			news.turn = ++state.turns;
			setUserData(state, id, before);
			draw();
			if (!away) view.message('That did not work. Try again.');
		}
	};

	// The page already shows the new value, so only a failure changes it again.
	const save = async (changes) => {
		const mine = saving = saveSettings(changes);
		try {
			stored = await mine;
		} catch (err) {
			console.warn('[fast] The settings were not saved:', err);
			saveFailed = true;
			if (!away) view.message('This setting could not be saved');
		}
		// While another save runs, its new value stays on the page.
		if (saving !== mine || !saveFailed) return;
		saveFailed = false;
		takeSettings(state, stored);
		draw();
	};
	const saved = () => saving.catch(() => {});

	// ---- over the player ----

	const checkNotice = () => {
		if (away && (!player || state.over.list || state.over.busy)) return;
		const notice = dueNotice(state);
		if (!notice) return;
		draw();
		setTimeout(() => {
			if (state.notice !== notice) return;
			state.notice = null;
			draw();
		}, notice.until - state.now);
	};
	// Draws again when the bar is due to go.
	const timeBar = () => {
		clearTimeout(barTimer);
		if (state.over.barUntil === Infinity || state.over.barUntil <= state.now) return;
		barTimer = setTimeout(() => {
			state.now = Date.now();
			draw();
		}, Math.max(0, state.over.barUntil - state.now));
	};
	const runOver = (command) => {
		draw();
		timeBar();
		if (state.message) over.message(state.message);
		switch (command?.type) {
			case 'channel':
				return player.play(command.channel, command.lineup);
			case 'pause':
				return player.pause();
			case 'controls':
				return player.controls();
			case 'skip':
				return player.skip(command.direction);
			case 'next':
				return player.next();
			case 'audio':
				return player.audio(command.index);
			case 'subtitle':
				return player.subtitle(command.index);
			case 'episodes':
				return player.episodes();
			case 'episode':
				return player.episode(command.item);
			case 'leave':
				return Promise.resolve(player.back()).catch(() => {}).then(() => closeApp?.());
			default:
				return undefined;
		}
	};
	const finishNumber = () => {
		if (!over || !state.over.typed) return;
		state.now = Date.now();
		runOver(takeNumber(state));
	};
	const pressOver = (name) => {
		state.now = Date.now();
		const {list} = state.over;
		const command = overKey(state, name);
		if (command === undefined) {
			draw();
			return false;
		}
		clearTimeout(numberTimer);
		if (state.over.typed) numberTimer = setTimeout(finishNumber, NUMBER_MS);
		over.message('');
		runOver(command);
		if (list && !state.over.list) checkNotice();
		return true;
	};
	const detach = () => {
		if (!player) return;
		player = null;
		clearTimeout(barTimer);
		clearTimeout(numberTimer);
		Object.assign(state.over, {list: '', typed: ''});
		over.destroy();
		over = null;
	};
	// The player is there, or the app is gone.
	const dropStartScreen = () => {
		started?.screen?.remove();
		if (started) started.screen = null;
	};
	const overPlayer = {
		attach: (attached) => {
			dropStartScreen();
			detach();
			player = attached;
			over = createOver();
			overPlayer.changed();
			return () => {
				if (player === attached) detach();
			};
		},
		changed: () => {
			if (!player) return;
			const now = player.state();
			state.now = Date.now();
			takePlayer(state, now);
			if (now.error !== shownError) {
				shownError = now.error;
				if (shownError) over.message(shownError);
			}
			timeBar();
			draw();
		},
		bar: () => {
			if (!player) return;
			state.now = Date.now();
			showBar(state);
			timeBar();
			draw();
		},
		moved: (seconds, length) => {
			if (!player) return;
			Object.assign(state.over, {seconds, length});
			over.moved(state.over);
		}
	};

	// ---- the full app ----

	const listen = () => {
		stopListening = [
			onMessage((message) => {
				if (message?.MessageType !== 'UserDataChanged' || (message.Data?.UserId && message.Data.UserId !== user?.Id)) return;
				const changes = {};
				(message.Data?.UserDataList || []).forEach((entry) => {
					changes[entry.ItemId] = entry;
				});
				if (changeUserData(state, changes)) draw();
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
		detach();
		state.over = null;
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
		window.removeEventListener('moonfin:deepLink', onTile);
		if (smartHub) window.removeEventListener('appcontrol', smartHub.handleDeepLink);
		clearInterval(ticker); // eslint-disable-line no-use-before-define
		view.destroy();
		root.style.display = 'none';
		return openApp({});
	};
	// Anything can have changed in the full app: the account, its PIN, the settings, the titles.
	const checkAfterApp = async (launch) => {
		const before = stored;
		const session = await restoreSession({retry: true});
		await saved();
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
			// A save since then is newer than what the session has read.
			if (stored === before) stored = session.settings;
			takeSettings(state, stored);
			draw();
		}
		if (launch.type === 'channel') return;
		if (launch.type === 'play') await readTitle(launch.item.SeriesId || launch.item.Id);
		else load('movies', true);
		if (launch.type !== 'play' || launch.item.SeriesId) load('shows', true);
	};

	const handOff = async (launch) => {
		if (away) return;
		away = true;
		carried = held !== null;
		state.bouquet = state.lineups.find(({channels}) => channels === launch.lineup)?.name;
		if (launch.type === 'channel' || launch.type === 'play') {
			started = launch;
			launch.screen = createStartScreen(root, launch, state);
		} else view.message('Opening', true);
		await new Promise(afterFrame);
		await saved();
		unlisten();
		let left = false;
		let unmount;
		const onExit = () => {
			if (left) return;
			left = true;
			closeApp = null;
			dropStartScreen();
			show();
			if (tile) openTile(); // eslint-disable-line no-use-before-define
			else checkAfterApp(launch).catch((err) => console.warn('[fast] The check after the app failed:', err));
		};
		try {
			unmount = await openApp({launch, onExit, overPlayer});
		} catch (err) {
			console.error('[fast] The full app did not open:', err);
			left = true;
			dropStartScreen();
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
				return handOff({type: 'play', item: command.movie.raw, resume: command.resume,
					options: command.resume ? undefined : {startPositionTicks: 0}
				});
			case 'settings':
				return handOff({type: 'settings'});
			case 'save':
				return save(command.changes);
			case 'title':
				return openTitle(command.id);
			case 'person':
				return openPerson(command.id);
			case 'watched':
				return mark(api.setWatched(command.id, command.value), command.id, {
					Played: before.played, PlaybackPositionTicks: before.ticks, UnplayedItemCount: before.unplayed
				});
			case 'favourite':
				return mark(api.setFavorite(command.id, command.value), command.id, {IsFavorite: !command.value});
			default:
				return exitApp();
		}
	};

	// ---- keys ----

	const press = (name, fromRemote) => {
		const page = top(state);
		const [base] = state.stack;
		const movie = page.type === 'title' ? movieById(state, page.id) : null;
		state.now = Date.now();
		const command = key(state, name);
		view.draw(state);
		view.message(state.message);
		if (top(state) !== page) speed.page();
		if (state.stack[0] !== base) listsOfPage().filter((list) => !state[list]).forEach((list) => load(list));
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
				return;
			}
			held = code;
			carried = false;
			lastKeyAt = Date.now();
			if (!player) return;
			// A press belongs to the one that got it first. While a key is down, only the lists move and a film skips.
			if (!repeated) taken = pressOver(nameOf(code)) ? code : null;
			else if (taken === code && (state.over.list ? ['UP', 'DOWN'] : state.over.live ? [] : ['LEFT', 'RIGHT']).includes(nameOf(code))) {
				pressOver(nameOf(code));
			}
			if (taken !== code) return;
			// The app does not see this key, but its screensaver has to wait.
			overPlayer.active?.();
			e.preventDefault();
			e.stopImmediatePropagation();
			return;
		}
		e.preventDefault();
		e.stopImmediatePropagation();
		held = code;
		const name = nameOf(code);
		if (repeated && !ARROWS.includes(name)) return;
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
		// The player counts a hold of a skip key until its release.
		const skipKey = state.over?.live === false && ['LEFT', 'RIGHT'].includes(nameOf(e.keyCode));
		if (!away || (e.keyCode === taken && !skipKey)) e.stopImmediatePropagation();
		if (e.keyCode === taken) taken = null;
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
		if ((away && !player) || document.hidden) return;
		state.now = Date.now();
		checkNotice();
		if (Date.now() - lastKeyAt < QUIET_MS || (away && state.over.list)) return;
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
