import {useEffect} from 'react';
import {act, render, renderHook} from '@testing-library/react';

import useInactivityTimer from '../hooks/useInactivityTimer';

const mockSession = {
	restoreSession: jest.fn(), loadGuide: jest.fn(), loadMovies: jest.fn(), loadBoxes: jest.fn(), loadDetails: jest.fn(), loadPerson: jest.fn(),
	loadShows: jest.fn(), loadShow: jest.fn(), loadActors: jest.fn(), saveSettings: jest.fn()
};
const mockApi = {setWatched: jest.fn(), setFavorite: jest.fn()};
const mockSocket = {open: false, listeners: new Set()};
const mockRemote = {ref: null, bound: false};
const mockExitApp = jest.fn();
const mockSmartHub = {
	tile: null,
	read: () => mockSmartHub.tile && window.dispatchEvent(new window.CustomEvent('moonfin:deepLink', {detail: mockSmartHub.tile}))
};

// The settings of the full app: what the TV stores, and the profile on the server with the calls it got.
const mockStorage = {};
const mockProfile = {values: {}, calls: [], answer: null, pull: null};

jest.mock('./session', () => mockSession);
jest.mock('react/jsx-dev-runtime', () => {
	const React = require('react');
	return {jsxDEV: (type, props) => React.createElement(type, props)};
});
jest.mock('../services/storage', () => ({
	getFromStorage: async (key) => mockStorage[key] && JSON.parse(mockStorage[key]),
	saveToStorage: async (key, value) => { mockStorage[key] = JSON.stringify(value); }
}));
jest.mock('../services/seerrApi', () => ({
	saveMoonfinProfile: async (name, profile) => {
		mockProfile.calls.push(['push', name, profile]);
		return mockProfile.answer();
	},
	moonfinPing: async () => ({installed: true}),
	getMoonfinThemes: async () => [],
	getMoonfinSettings: async () => {
		mockProfile.calls.push(['pull']);
		await mockProfile.pull?.();
		return {tv: mockProfile.values};
	}
}));
jest.mock('../services/jellyfinApi', () => ({
	api: mockApi, getServerUrl: () => 'http://server', reportCapabilities: () => {}
}));
jest.mock('../services/serverSocket', () => ({
	connect: () => { mockSocket.open = true; },
	disconnect: () => { mockSocket.open = false; },
	onMessage: (listener) => {
		mockSocket.listeners.add(listener);
		return () => mockSocket.listeners.delete(listener);
	},
	onConnectionChange: () => () => {}
}));
jest.mock('../services/remoteControl', () => ({
	setAppControls: (ref) => {
		mockRemote.ref = ref;
		return () => { mockRemote.ref = null; };
	},
	bindTo: () => { mockRemote.bound = true; },
	reset: () => { mockRemote.bound = false; }
}));
jest.mock('../services/userDataSync', () => ({reset: () => {}, bindTo: () => {}}));
jest.mock('@moonfin/platform-tizen/smarthub', () => ({handleDeepLink: () => mockSmartHub.read()}));
jest.mock('../utils/appLifecycle', () => ({exitApp: () => mockExitApp()}));

const {start} = require('./index');
const {summary} = require('./speed');
const {parseEpisode, parseMovie, parseProgram, pickEpisode} = require('./logic');
const {paceArrowKeys} = require('../utils/keys');
const {SettingsProvider, useSettings} = require('../context/SettingsContext');

const CODES = {OK: 13, LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, RETURN: 10009, EXIT: 10182, GUIDE: 458, INFO: 457, RED: 403, GREEN: 404, YELLOW: 405, BLUE: 406, CHUP: 427, CHDN: 428};
const MIN = 60000;
// Search, the settings, and there the last line.
const OPEN_APP = '0 0 DOWN DOWN DOWN DOWN DOWN DOWN OK';
const TICKS = 10000 * MIN;
const NOW = new Date(2026, 11, 23, 20, 34).getTime();

const programsOf = (id) => [[-34, 60, 'News'], [60, 120, 'Film'], [200, 260, 'Late']].map(([from, to, name]) => parseProgram({
	Id: `${id}-${name}`, ChannelId: id, Name: `${name} ${id}`, StartDate: new Date(NOW + from * MIN).toISOString(), EndDate: new Date(NOW + to * MIN).toISOString()
}));
const channels = Array.from({length: 62}, (_, i) => ({Id: `c${i}`, Name: `Channel ${i}`, Tags: [i < 40 ? 'A' : 'B'], ImageTags: {Primary: 't'}}));
const programs = channels.reduce((all, channel, i) => ({...all, [channel.Id]: i === 39 ? [] : programsOf(channel.Id)}), {});
const rawMovie = (i, extra) => ({
	Id: `m${i}`, Name: `Movie ${String(i).padStart(3, '0')}`, RunTimeTicks: 100 * TICKS, CommunityRating: 5, ProductionYear: 2000,
	DateCreated: `2026-01-01T00:00:00.${String(999 - i)}Z`, Genres: ['Drama'], ImageTags: {Primary: 'p', Logo: 'l'}, BackdropImageTags: ['b'], UserData: {}, ...extra
});
const rawMovies = Array.from({length: 226}, (_, i) => rawMovie(i));
// Sixty sport events on sixty channels: c0 to c11 are live, the others start later today.
const sportOf = (i, extra) => {
	const from = i < 12 ? -10 - i : 30 + i;
	return parseProgram({
		Id: `e${i}`, ChannelId: `c${i}`, Name: `Live Handball: Home ${i} - Away ${i}`, Genres: ['Sport'],
		StartDate: new Date(NOW + from * MIN).toISOString(), EndDate: new Date(NOW + (from + 90) * MIN).toISOString(), ...extra
	});
};
const sportsGuide = {channels, programs: channels.slice(0, 60).reduce((all, {Id}, i) => ({...all, [Id]: [sportOf(i)]}), {})};

const rawShow = (i, extra) => rawMovie(i, {Id: `s${i}`, Name: `Show ${i}`, Type: 'Series', RunTimeTicks: 0, UserData: {UnplayedItemCount: 3}, ...extra});
const rawEpisode = (id, season, number, extra) => ({
	Id: id, SeriesId: 's0', Name: `Part ${number}`, Type: 'Episode', ParentIndexNumber: season, IndexNumber: number, RunTimeTicks: 40 * TICKS,
	Overview: `About ${id}`, ImageTags: {}, ...extra
});
const rawEpisodes = [
	rawEpisode('e1', 1, 1, {UserData: {Played: true}, ImageTags: {Primary: 'p'}}),
	rawEpisode('e2', 1, 2, {UserData: {PlaybackPositionTicks: 10 * TICKS}}), rawEpisode('e3', 1, 3), rawEpisode('e4', 2, 1)
];
const showWith = (raws, nextUp, extra) => {
	const episodes = raws.map(parseEpisode);
	return {cast: [{id: 'p1', name: 'Al', role: 'Vincent'}], similar: ['m7'], raw: {}, episodes, play: pickEpisode(episodes, nextUp), ...extra};
};
const libraries = (extra) => ({
	shows: [0, 1, 2].map((i) => parseMovie(rawShow(i))), anime: [parseMovie(rawShow(9, {Name: 'Akira'}))], next: [parseEpisode(rawEpisodes[1])], ...extra
});

let root, openApp, unmount, stopPacing;

const $ = (selector) => root.querySelector(selector);
const $$ = (selector) => Array.from(root.querySelectorAll(selector));
const settle = (ms = 0) => act(async () => {
	await jest.advanceTimersByTimeAsync(ms);
});
const fire = (type, name, init) => {
	const e = new window.KeyboardEvent(type, {bubbles: true, cancelable: true, ...init});
	Object.defineProperty(e, 'keyCode', {get: () => CODES[name] || 48 + Number(name)});
	document.body.dispatchEvent(e);
};
const down = (name, init) => fire('keydown', name, init);
const up = (name) => fire('keyup', name);
const press = async (names) => {
	for (const name of names.split(' ')) {
		down(name);
		up(name);
		await settle(20);
	}
};
const focused = () => {
	const all = $$('[data-focus="true"]');
	expect(all).toHaveLength(1);
	return all[0];
};
// Without the start screen, which has tests of its own.
const launches = () => openApp.mock.calls.map(([options]) => {
	const launch = {...options?.launch};
	delete launch.screen;
	return launch;
});
const leaveApp = async () => {
	openApp.mock.calls[openApp.mock.calls.length - 1][0].onExit();
	await settle(20);
};

const HANDBALL = {v: 'Handball', sp: 'Handball', k: 'sport', p: 1};
const begin = async ({settings, ...session} = {}) => {
	mockSession.restoreSession.mockResolvedValue({
		status: 'ok', user: {Id: 'u1'}, settings: {fastFollow: [HANDBALL], ...settings}, ...session
	});
	start({root, openApp});
	await settle(50);
};
const toMovies = () => press('YELLOW');
const events = () => $$('[data-event]').map((tile) => tile.dataset.event);
const emptyText = () => $('[data-empty]').textContent;
const hint = () => $('[data-hint]').textContent;
const pageName = () => $('[data-fast-page]').dataset.fastPage;
const beginSport = async (session) => {
	mockSession.loadGuide.mockResolvedValue(sportsGuide);
	await begin(session);
};
const toTitle = async () => {
	await toMovies();
	await press('OK');
};

beforeEach(() => {
	jest.useFakeTimers({now: NOW, doNotFake: ['performance']});
	jest.spyOn(console, 'warn').mockImplementation(() => {});
	jest.spyOn(console, 'error').mockImplementation(() => {});
	stopPacing = [];
	const add = window.addEventListener.bind(window);
	jest.spyOn(window, 'addEventListener').mockImplementation((type, listener, options) => {
		stopPacing.push(() => window.removeEventListener(type, listener, options));
		add(type, listener, options);
	});
	unmount = jest.fn();
	openApp = jest.fn(() => Promise.resolve(unmount));
	root = document.body.appendChild(document.createElement('div'));
	mockSession.restoreSession.mockReset();
	mockSession.loadGuide.mockReset().mockResolvedValue({channels, programs});
	mockSession.loadMovies.mockReset().mockResolvedValue(rawMovies.map(parseMovie));
	mockSession.loadBoxes.mockReset().mockResolvedValue([]);
	mockSession.loadDetails.mockReset().mockResolvedValue({cast: [{id: 'p1', name: 'Al', role: 'Vincent'}], similar: ['m7'], raw: {}});
	mockSession.loadPerson.mockReset().mockResolvedValue([parseMovie(rawMovie(3))]);
	mockSession.loadShows.mockReset().mockResolvedValue(libraries());
	mockSession.loadShow.mockReset().mockResolvedValue(showWith(rawEpisodes, 'e2'));
	mockSession.saveSettings.mockReset().mockImplementation((changes) => Promise.resolve(changes));
	mockSession.loadActors.mockReset().mockResolvedValue([{id: 'p1', name: 'Al Bravo', count: 2, tag: 'x'}]);
	mockApi.setWatched.mockReset().mockResolvedValue({});
	mockApi.setFavorite.mockReset().mockResolvedValue({});
	mockExitApp.mockReset();
	mockSmartHub.tile = null;
	mockSocket.listeners.clear();
});
afterEach(() => {
	stopPacing.forEach((stop) => stop());
	jest.clearAllTimers();
	jest.useRealTimers();
	jest.restoreAllMocks();
	root.remove();
});

describe('who gets the fast pages', () => {
	test('a restricted profile goes to the full app and sees no fast page', async () => {
		await begin({status: 'app'});
		expect(openApp).toHaveBeenCalledTimes(1);
		expect(openApp.mock.calls[0][0]?.onExit).toBeUndefined();
		expect($('[data-fast-page]')).toBeNull();
	});

	test('the sign-in happens in the full app, and then the fast pages start', async () => {
		await begin({status: 'login'});
		expect(launches()).toEqual([{type: 'login'}]);
		mockSession.restoreSession.mockResolvedValue({status: 'ok', user: {Id: 'u1'}, settings: {}});
		await leaveApp();
		expect($('[data-fast-page="now"]')).not.toBeNull();
		expect(openApp).toHaveBeenCalledTimes(1);
	});

	test('a sign-in that fails twice ends in the full app for good', async () => {
		await begin({status: 'login'});
		await leaveApp();
		expect(openApp).toHaveBeenCalledTimes(2);
		expect(openApp.mock.calls[1][0]?.onExit).toBeUndefined();
	});
});

describe('a slow or empty server', () => {
	test.each(['RETURN', 'EXIT'])('while the server is slow the screen says so, and %s closes the app', async (name) => {
		mockSession.restoreSession.mockReturnValue(new Promise(() => {}));
		start({root, openApp});
		await settle(0);
		expect(root.textContent).toMatch(/20:34.*Connecting to Jellyfin.*RETURN/);
		await press(name);
		expect(mockExitApp).toHaveBeenCalledTimes(1);
	});

	test('the wait ends with the first page, and RETURN then asks first', async () => {
		let answer;
		mockSession.loadGuide.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
		await begin();
		expect(root.textContent).toContain('Connecting to Jellyfin');
		answer({channels, programs});
		await settle(20);
		expect(root.textContent).not.toContain('Connecting to Jellyfin');
		await press('RETURN');
		expect(mockExitApp).not.toHaveBeenCalled();
	});

	test('the wait does not cover the full app or take its keys', async () => {
		await begin({status: 'app'});
		expect(root.childNodes).toHaveLength(0);
		expect(root.className).toBe('');
		await press('RETURN');
		expect(mockExitApp).not.toHaveBeenCalled();
	});

	test('a guide without channels says so, keeps the page keys and is asked for again', async () => {
		mockSession.loadGuide.mockResolvedValue({channels: [], programs: {}});
		await begin();
		expect(emptyText()).toBe('The server sent no channels. Trying again.');
		expect(focused().textContent).toContain('Choose your sports');
		await press('GREEN');
		expect($('[data-fast-page]').textContent).toContain('The server sent no channels');
		mockSession.loadGuide.mockResolvedValue({channels, programs});
		await settle(31000);
		await press('RIGHT LEFT');
		expect(focused().textContent).toContain('News c0');
	});

	test('the focus stays when the half hour turns on a channel without a guide', async () => {
		await begin();
		await press('GREEN CHDN UP RIGHT DOWN');
		for (let i = 0; i < 39; i++) await press('DOWN');
		await settle(27 * MIN);
		expect(focused().closest('[data-channel-row]').dataset.channelRow).toBe('c39');
	});
});

describe('Smart Hub tiles', () => {
	const tile = {id: 'm5', type: 'movie', serverId: 's1'};

	test('a start from a tile opens its title once, without a wait for the guide', async () => {
		mockSmartHub.tile = tile;
		mockSession.loadGuide.mockReturnValue(new Promise(() => {}));
		await begin();
		await settle(50);
		expect(launches()).toEqual([{type: 'tile', tile}]);
		await leaveApp();
		expect($('[data-fast-page="now"]')).not.toBeNull();
		await settle(50);
		expect(openApp).toHaveBeenCalledTimes(1);
	});

	test('a tile chosen during playback closes the player and opens its title', async () => {
		await begin();
		await press('GREEN OK');
		await settle(50);
		mockSmartHub.tile = tile;
		window.dispatchEvent(new window.Event('appcontrol'));
		await settle(50);
		expect(unmount).toHaveBeenCalledTimes(1);
		expect(launches()).toEqual([expect.objectContaining({type: 'channel'}), {type: 'tile', tile}]);
	});

	test('the full app opens the tile when it does the sign-in, and the fast pages leave it', async () => {
		mockSmartHub.tile = tile;
		await begin({status: 'login'});
		mockSession.restoreSession.mockResolvedValue({status: 'ok', user: {Id: 'u1'}, settings: {}});
		await leaveApp();
		await settle(50);
		expect(launches()).toEqual([{type: 'login'}]);
	});
});

describe('over the player', () => {
	const numbered = channels.map((channel, i) => ({...channel, Type: 'TvChannel', ChannelNumber: String(i + 1)}));
	const guide = {channels: numbered, programs: {...sportsGuide.programs, c60: programsOf('c60')}};
	const movie = {Id: 'm1', Name: 'Movie', Type: 'Movie'};
	let player, seen, stopPlayer;

	const layer = () => document.querySelector('.fast-over');
	const $over = (selector) => layer()?.querySelector(selector) || null;
	const list = () => $over('[data-over]')?.dataset.over || null;
	const items = () => Array.from(layer().querySelectorAll('[data-over-item]')).map((item) => item.dataset.overItem);
	const focusedItem = () => $over('[data-over-item][data-focus="true"]')?.dataset.overItem;
	const played = () => player.play.mock.calls.map(([{Id}]) => Id);
	const change = (changes) => {
		Object.assign(player.current, changes);
		player.over.changed();
	};
	// The full app opens its player, which listens to the keys after the fast page. `seen` holds what reaches it.
	const openPlayer = async (state) => {
		const options = openApp.mock.calls[openApp.mock.calls.length - 1][0];
		player = {
			current: {item: options.launch.channel || movie, isLiveTV: Boolean(options.launch.channel), paused: false, error: null, busy: false, controls: false, ...state},
			over: options.overPlayer, state: () => player.current,
			play: jest.fn((channel) => change({item: channel, isLiveTV: true})),
			pause: jest.fn(() => change({paused: !player.current.paused})), controls: jest.fn(() => change({controls: true})), back: jest.fn(),
			audio: jest.fn(), subtitle: jest.fn(), next: jest.fn(), skip: jest.fn(), episodes: jest.fn(), episode: jest.fn()
		};
		seen = [];
		const listen = (e) => seen.push(`${e.type === 'keyup' ? 'up ' : ''}${Object.keys(CODES).find((name) => CODES[name] === e.keyCode) || e.keyCode - 48}`);
		window.addEventListener('keydown', listen, true);
		window.addEventListener('keyup', listen, true);
		stopPlayer = player.over.attach(player);
		await settle(20);
	};
	// Channel 0 plays in the lineup of all channels.
	const beginLive = async (state, settings = {}, data = guide) => {
		mockSession.loadGuide.mockResolvedValue(data);
		await begin({settings});
		await press('OK');
		await openPlayer(state);
	};
	const beginFilm = async (settings, data = guide, state) => {
		mockSession.loadGuide.mockResolvedValue(data);
		await begin({settings});
		await press('YELLOW OK OK');
		expect(launches()[0].type).toBe('play');
		await openPlayer(state);
	};
	const beginVideo = (state) => beginFilm({}, guide, state);
	const tracks = {
		audio: [{index: 1, displayTitle: 'German'}, {index: 2, language: 'eng'}], audioIndex: 1,
		subtitles: [{index: 3, displayTitle: 'English SDH'}, {index: 4}], subtitleIndex: -1
	};
	const film = {Id: 'm1', Name: 'Heat', Type: 'Movie', ProductionYear: 1995, RunTimeTicks: 170 * TICKS};
	const episode = {Id: 'e2', Name: 'Pilot', Type: 'Episode', SeriesId: 's0', SeriesName: 'Dark', ParentIndexNumber: 1, IndexNumber: 2};
	const rows = () => Array.from(layer().querySelectorAll('[data-panel]')).map((row) => row.dataset.panel);
	const checked = () => Array.from(layer().querySelectorAll('[data-checked]')).map((row) => row.dataset.panel || row.dataset.episode);
	const focusedRow = () => {
		const row = $over('[data-focus="true"]');
		return row && (row.dataset.panel || row.dataset.episode);
	};
	const filmBar = () => $over('[data-film-bar]');

	afterEach(() => stopPlayer?.());

	test.each(['RED', 'UP'])('%s opens the Now list without the event on the screen, and no key asks the server', async (name) => {
		await beginLive();
		const calls = mockSession.loadGuide.mock.calls.length;
		await press(name);
		expect(list()).toBe('now');
		expect($over('[data-over]').textContent).toMatch(/^NowOn now/);
		expect(items().slice(0, 3)).toEqual(['e1', 'e2', 'e3']);
		expect(focusedItem()).toBe('e1');
		expect($over('[data-go-back]')).toBeNull();
		await press('DOWN DOWN UP');
		expect(focusedItem()).toBe('e2');
		for (let i = 0; i < 70; i++) await press('DOWN');
		expect(focusedItem()).toBe('e59');
		expect(items().length).toBeLessThanOrEqual(40);
		expect(seen).toEqual([]);
		expect(mockSession.loadGuide).toHaveBeenCalledTimes(calls);
		expect(player.back).not.toHaveBeenCalled();
		expect(root.style.display).toBe('none');
		await press('LEFT CHUP 5 GREEN GUIDE');
		expect(list()).toBe('now');
		await press('RETURN');
		expect(list()).toBeNull();
		expect(seen).toEqual([]);
	});

	test('the running events come by rank and the later ones by time', async () => {
		const football = (i, name, from) => sportOf(i, {
			Name: name, StartDate: new Date(NOW + from * MIN).toISOString(), EndDate: new Date(NOW + (from + 90) * MIN).toISOString()
		});
		const data = {channels: numbered.slice(0, 5), programs: {
			c0: [football(0, 'Live Handball: A - B', -5)], c1: [football(1, 'Live Handball: C - D', -5)],
			c2: [football(2, 'Live PL: Red Town - E', -5)], c3: [football(3, 'Live Handball: F - G', 90)], c4: [football(4, 'Live Handball: H - I', 60)]
		}};
		await beginLive({item: numbered[0]}, {fastFollow: [{v: 'Red Town', sp: 'Football', lg: 'Premier League', k: 'team', p: 3}, HANDBALL]}, data);
		await press('RED');
		expect(items()).toEqual(['e2', 'e1', 'e4', 'e3']);
		expect($over('[data-over]').textContent).toMatch(/On now.*Later today/);
	});

	test('without another event the list says so', async () => {
		await beginLive({}, {}, {channels: numbered, programs: {c0: [sportOf(0)]}});
		await press('RED');
		expect($over('[data-over]').textContent).toContain('Nothing else you follow is on now');
		await press('OK DOWN');
		expect(player.play).not.toHaveBeenCalled();
	});

	test('OK watches in the same player, and "Go back to" leads to the event before', async () => {
		await beginLive();
		await press('RED DOWN OK');
		expect(played()).toEqual(['c2']);
		expect(player.play.mock.calls[0][1].map(({Id}) => Id)).toContain('c2');
		expect(list()).toBeNull();
		expect(openApp).toHaveBeenCalledTimes(1);
		await press('RED');
		expect(items().slice(0, 3)).toEqual(['e0', 'e1', 'e3']);
		expect($over('[data-go-back="true"]').dataset.overItem).toBe('e0');
		await press('OK');
		expect(played()).toEqual(['c2', 'c0']);
	});

	test('LEFT opens the channel list on the channel, CH changes the bouquet, and any channel can start', async () => {
		await beginLive({item: numbered[38]});
		await press('LEFT');
		expect(list()).toBe('channels');
		expect(focusedItem()).toBe('c38');
		await press('DOWN');
		expect(focusedItem()).toBe('c39');
		await press('RETURN LEFT');
		expect(focusedItem()).toBe('c38');
		await press('LEFT');
		expect(list()).toBeNull();
		await press('LEFT CHDN');
		expect($over('[data-over]').textContent).toMatch(/^B/);
		expect(focusedItem()).toBe('c40');
		for (let i = 0; i < 20; i++) await press('DOWN');
		expect(focusedItem()).toBe('c60');
		expect($over('[data-focus]').textContent).toContain('Channel 60, until 21:34');
		await press('DOWN');
		expect($over('[data-focus]').textContent).toContain('No programme now');
		await press('OK');
		expect(played()).toEqual(['c61']);
		expect(player.play.mock.calls[0][1].map(({Id}) => Id)).toHaveLength(22);
		expect(seen).toEqual([]);
	});

	test('the bouquet of the channel that plays is the one of the list, until a channel starts from another', async () => {
		const title = () => $over('.fast-panel-title').textContent;
		const lineupOf = (call) => player.play.mock.calls[call][1];
		await beginLive({item: numbered[38]});
		await press('LEFT CHDN OK');
		expect(played()).toEqual(['c40']);
		await press('LEFT');
		expect(title()).toBe('B');
		await press('CHUP');
		expect(title()).not.toBe('B');
		await press('RETURN LEFT');
		expect(title()).toBe('B');
		await press('RETURN 4 2');
		expect(played()).toEqual(['c40', 'c41']);
		expect(lineupOf(1)).toBe(lineupOf(0));
		// The next channel did not start, so the player has its old lineup again. The guide has built new ones since.
		await settle(MIN);
		await press('LEFT CHUP OK');
		expect(player.play.mock.calls[2][1]).not.toBe(lineupOf(0));
		change({item: numbered[41], lineup: lineupOf(0)});
		await press('LEFT');
		expect(title()).toBe('B');
	});

	test('a channel without programme and bouquet starts by its number, also with zeros before it, among all channels', async () => {
		const extra = {Id: 'x', Name: 'Extra', Type: 'TvChannel', ChannelNumber: '90'};
		await beginLive({}, {}, {...guide, channels: [...numbered, extra]});
		await press('0 9 0');
		await settle(1600);
		expect(played()).toEqual(['x']);
		expect(player.play.mock.calls[0][1]).toHaveLength(numbered.length + 1);
	});

	test('the channel on the screen can be chosen again, since the player may be about to leave it', async () => {
		await beginLive();
		player.play.mockImplementation(() => {});
		await press('LEFT DOWN OK LEFT OK');
		expect(played()).toEqual(['c1', 'c0']);
	});

	test('keys in a list hold off the screensaver of a paused player, without a render in the app', async () => {
		await beginLive({paused: true});
		let renders = 0;
		const {result, unmount: stopTimer} = renderHook(() => {
			renders++;
			return useInactivityTimer(90, true);
		});
		player.over.active = result.current.dismiss;
		await press('LEFT');
		for (let i = 0; i < 20; i++) {
			await press(i % 2 ? 'UP' : 'DOWN');
			await settle(10000);
		}
		expect(list()).toBe('channels');
		expect(renders).toBe(1);
		await settle(90000);
		expect(result.current.isInactive).toBe(true);
		stopTimer();
	});

	test('RED goes from the channel list to the Now list', async () => {
		await beginLive();
		await press('LEFT RED');
		expect(list()).toBe('now');
		await press('RED');
		expect(list()).toBeNull();
	});

	test('digits start the only channel that fits at once, else after a moment, and say when there is none', async () => {
		await beginLive();
		await press('1 2');
		expect(played()).toEqual(['c11']);
		await press('3');
		expect($over('[data-number]').textContent).toBe('Channel 3');
		await settle(1400);
		expect(played()).toEqual(['c11']);
		await settle(200);
		expect(played()).toEqual(['c11', 'c2']);
		expect($over('[data-number]')).toBeNull();
		await press('6 9');
		await settle(1600);
		expect(layer().textContent).toContain('No channel 69');
		expect(played()).toHaveLength(2);
		expect(seen).toEqual([]);
	});

	test('the player keeps CH and RETURN, and gets OK as pause', async () => {
		await beginLive();
		await press('OK OK');
		expect(player.pause).toHaveBeenCalledTimes(2);
		expect(seen).toEqual([]);
		await press('CHUP RETURN');
		expect(seen.filter((name) => !name.startsWith('up'))).toEqual(['CHUP', 'RETURN']);
		await press('GREEN YELLOW BLUE');
		expect(seen).toHaveLength(4);
		await press('RED');
		expect(list()).toBe('now');
	});

	test('DOWN in live TV opens a panel with the tracks of the player, not the old controls', async () => {
		await beginLive(tracks);
		await press('DOWN');
		expect(list()).toBe('panel');
		expect(rows()).toEqual(['subtitle:-1', 'subtitle:3', 'subtitle:4', 'audio:1', 'audio:2', 'more']);
		expect(layer().textContent).toMatch(/Subtitles.*Off.*English SDH.*Track 2.*Audio.*German.*eng.*More/);
		expect(player.controls).not.toHaveBeenCalled();
	});

	test('an episode panel starts with the next and all episodes, a film panel does not', async () => {
		await beginVideo({...tracks, item: episode, isEpisode: true, next: {Id: 'e3', Name: 'Secrets'}});
		await press('DOWN');
		expect(rows().slice(0, 3)).toEqual(['next', 'all', 'subtitle:-1']);
		expect($over('[data-panel="next"]').textContent).toContain('Secrets');
		change({next: null});
		expect(rows()[0]).toBe('all');
		change({item: film, isEpisode: false});
		await press('DOWN');
		expect(rows()[0]).toBe('subtitle:-1');
	});

	test('OK on another track switches once and closes, on the active one it only closes', async () => {
		await beginVideo(tracks);
		await press('DOWN');
		expect(checked()).toEqual(['subtitle:-1', 'audio:1']);
		await press('OK');
		expect(list()).toBeNull();
		expect(player.subtitle).not.toHaveBeenCalled();
		await press('DOWN DOWN OK');
		expect(player.subtitle.mock.calls).toEqual([[3]]);
		await press('DOWN DOWN DOWN DOWN DOWN OK');
		expect(player.audio.mock.calls).toEqual([[2]]);
		change({subtitleIndex: 3});
		await press('DOWN OK');
		expect(player.subtitle.mock.calls).toEqual([[3], [-1]]);
		expect(list()).toBeNull();
	});

	test('Next episode and More reach the player once and close the panel', async () => {
		await beginVideo({item: episode, isEpisode: true, next: {Id: 'e3', Name: 'Secrets'}});
		await press('DOWN OK');
		expect(player.next).toHaveBeenCalledTimes(1);
		expect(list()).toBeNull();
		await press('DOWN DOWN DOWN DOWN OK');
		expect(player.controls).toHaveBeenCalledTimes(1);
		expect(list()).toBeNull();
	});

	test('All episodes waits for the list, focuses the current one, plays another and returns to its row', async () => {
		await beginVideo({item: episode, isEpisode: true, episodes: null});
		await press('DOWN OK');
		expect(list()).toBe('episodes');
		expect(player.episodes).toHaveBeenCalledTimes(1);
		expect(layer().textContent).toContain('Loading');
		change({episodesFailed: true});
		expect(layer().textContent).toContain('The episodes did not load');
		const raws = [rawEpisodes[0], {...rawEpisodes[1], Id: 'e2'}, rawEpisodes[2]];
		change({episodesFailed: false, episodes: raws});
		expect(checked()).toEqual(['e2']);
		expect(focusedRow()).toBe('e2');
		await press('RETURN');
		expect(list()).toBe('panel');
		expect(focusedRow()).toBe('all');
		await press('OK DOWN OK');
		expect(player.episode.mock.calls).toEqual([[raws[2]]]);
	});

	test('a film takes OK, LEFT and RIGHT, repeats a held skip and lets its release through', async () => {
		await beginVideo();
		await press('OK');
		expect(player.pause).toHaveBeenCalledTimes(1);
		down('RIGHT');
		down('RIGHT', {repeat: true});
		up('RIGHT');
		await press('LEFT');
		expect(player.skip.mock.calls).toEqual([[1], [1], [-1]]);
		expect(seen).toEqual(['up RIGHT', 'up LEFT']);
		await press('UP');
		expect(list()).toBe('now');
		await press('RED RED');
		expect(list()).toBe('now');
	});

	test('the film bar names the film or episode with its times and the seek step', async () => {
		await beginVideo({item: film, seekStep: 30});
		player.over.moved(65, 3725);
		expect(filmBar().textContent).toMatch(/Heat.*1995.*2 h 50 min.*1:05.*1:02:05.*Skip 30 s/);
		expect(filmBar().querySelector('.fast-bar > i').style.width).toBe('1.74%');
		change({item: episode});
		expect(filmBar().textContent).toMatch(/Dark.*Season 1, episode 2: Pilot/);
	});

	test('the film bar hides after four seconds, comes back on a skip and stays on pause', async () => {
		await beginVideo({loading: true});
		await settle(4000);
		expect(filmBar()).toBeNull();
		change({loading: false});
		expect(filmBar()).not.toBeNull();
		await settle(4000);
		await press('RIGHT');
		expect(filmBar()).not.toBeNull();
		await settle(4000);
		expect(filmBar()).toBeNull();
		await press('OK');
		await settle(20000);
		expect(filmBar()).not.toBeNull();
		expect($over('.fast-over-pause')).not.toBeNull();
		await press('OK');
		expect(filmBar()).not.toBeNull();
		await settle(4000);
		expect(filmBar()).toBeNull();
		player.over.bar();
		expect(filmBar()).not.toBeNull();
	});

	test('RETURN in a film closes the panel, then the bar, and only then leaves', async () => {
		await beginVideo();
		await press('DOWN RETURN');
		expect(list()).toBeNull();
		await press('RETURN');
		expect(filmBar()).toBeNull();
		expect(seen.filter((name) => !name.startsWith('up'))).toEqual([]);
		await press('RETURN');
		expect(seen.filter((name) => !name.startsWith('up'))).toEqual(['RETURN']);
	});

	test('a new position only changes the times of a bar that is in the page', async () => {
		await beginVideo();
		player.over.moved(1, 100);
		const nodes = layer().querySelectorAll('*').length;
		player.over.moved(50, 100);
		expect(layer().querySelectorAll('*')).toHaveLength(nodes);
		expect(filmBar().textContent).toContain('0:50');
		await settle(4000);
		const before = layer().innerHTML;
		player.over.moved(70, 100);
		expect(layer().innerHTML).toBe(before);
	});

	test('old controls, a busy player, another item and a failure take the keys or the panel away', async () => {
		await beginVideo();
		change({controls: true});
		await press('OK DOWN LEFT');
		expect(player.pause).not.toHaveBeenCalled();
		expect(list()).toBeNull();
		for (const changes of [{busy: true}, {item: episode}, {failed: true}]) {
			change({controls: false, busy: false});
			await press('DOWN');
			expect(list()).toBe('panel');
			change(changes);
			expect(list()).toBeNull();
		}
		await press('DOWN OK');
		expect(player.pause).not.toHaveBeenCalled();
		expect(list()).toBeNull();
	});

	test('a failed channel opens no panel, and OK tries again', async () => {
		await beginLive({failed: true});
		await press('DOWN');
		expect(list()).toBeNull();
		await press('OK');
		expect(player.pause).toHaveBeenCalledTimes(1);
	});

	test('GUIDE leaves for Live TV on this channel', async () => {
		await beginLive({item: numbered[7]});
		await press('GUIDE');
		expect(player.back).toHaveBeenCalledTimes(1);
		expect(root.style.display).toBe('');
		expect(pageName()).toBe('live');
		expect(focused().closest('[data-channel-row]').dataset.channelRow).toBe('c7');
		expect(layer()).toBeNull();
	});

	test('OK on a later event leaves for Live TV on this programme', async () => {
		await beginLive();
		await press('RED');
		for (let i = 0; i < 11; i++) await press('DOWN');
		expect(focusedItem()).toBe('e12');
		await press('OK');
		expect(player.play).not.toHaveBeenCalled();
		expect(player.back).toHaveBeenCalledTimes(1);
		expect(pageName()).toBe('live');
		expect(focused().textContent).toContain('Home 12 – Away 12');
	});

	test('the live bar shows at the start, after a change and on pause, for four seconds', async () => {
		await beginLive();
		expect($over('[data-live-bar]').textContent).toMatch(/Home 0 – Away 0.*Channel 0.*20:24.*21:54.*Pause/);
		await settle(4000);
		expect($over('[data-live-bar]')).toBeNull();
		change({item: numbered[60]});
		expect($over('[data-live-bar]').textContent).toContain('News c60');
		await settle(4000);
		await press('OK');
		expect($over('[data-live-bar]').textContent).toContain('Play');
		await settle(4000);
		expect($over('[data-live-bar]')).toBeNull();
	});

	test('a loading channel shows its loading screen until it plays, also under the list', async () => {
		await beginLive({loading: true});
		const bar = () => $over('[data-loading="live"]');
		await settle(4000);
		expect(bar().textContent.replace(/\s+/g, ' ')).toBe('Home 0 – Away 0Loading · until 21:54CH ▲▼ChannelRETURNLeave');
		expect(bar().querySelector('.fast-over-logo img')).not.toBeNull();
		expect(bar().textContent).not.toContain('20:24');
		// jsdom keeps no gradient, so the writes are recorded.
		const written = [];
		Object.defineProperty(bar().style, 'background', {set: (value) => {
			written.push(value);
		}, get: () => ''});
		change({});
		expect(written.pop()).toContain('7,28,66');
		expect(bar().querySelector('.fast-moving')).not.toBeNull();
		await press('LEFT');
		expect(list()).toBe('channels');
		expect(bar()).not.toBeNull();
		await press('RETURN');
		change({failed: true});
		expect(bar()).toBeNull();
		change({failed: false, loading: false});
		expect(bar()).toBeNull();
		await press('OK');
		const normal = $over('[data-live-bar]');
		expect(normal.textContent).toContain('20:24');
		expect(written.pop()).toBe('');
		expect(normal.querySelector('.fast-moving')).toBeNull();
	});

	test('a loading channel without a programme is neutral and names only the channel', async () => {
		await beginLive();
		change({item: numbered[61], loading: true, failed: true});
		// jsdom keeps no gradient, so the writes are recorded.
		const written = [];
		change({failed: false});
		const bar = $over('[data-loading="live"]');
		Object.defineProperty(bar.style, 'background', {set: (value) => {
			written.push(value);
		}, get: () => ''});
		change({});
		expect(written.pop()).toContain('26,26,30');
		expect(bar.querySelector('.fast-over-title').textContent).toBe('Channel 61');
		expect(bar.querySelector('.fast-over-line').textContent).toBe('Loading');
	});

	test('in a film the other keys stay with the player, and OK in the Now list starts the channel', async () => {
		await beginFilm();
		const names = ['CHUP', 'GREEN', 'YELLOW', 'BLUE', 'GUIDE', 'EXIT', '5'];
		await press(names.join(' '));
		expect(seen.filter((name) => !name.startsWith('up'))).toEqual(names);
		expect($over('[data-live-bar]')).toBeNull();
		await press('RED DOWN OK');
		expect(played()).toEqual(['c1']);
		expect(seen).toHaveLength(2 * names.length);
	});

	test('a busy player keeps every key, and an open list closes', async () => {
		await beginLive();
		await press('RED');
		change({busy: true});
		expect(list()).toBeNull();
		await press('RED OK 5');
		expect(seen).toHaveLength(6);
		change({busy: false});
		stopPlayer();
		expect(layer()).toBeNull();
		await press('RED');
		expect(seen).toHaveLength(8);
	});

	test('a skip prompt keeps only OK and RETURN, and a list over it takes them', async () => {
		await beginVideo(tracks);
		change({prompt: true, paused: true});
		await press('OK RETURN');
		expect(seen.filter((name) => !name.startsWith('up'))).toEqual(['OK', 'RETURN']);
		expect(filmBar()).not.toBeNull();
		expect($over('.fast-over-pause')).not.toBeNull();
		await press('RIGHT');
		expect(player.skip).toHaveBeenCalledWith(1);
		await press('DOWN');
		expect(list()).toBe('panel');
		await press('RETURN');
		expect(list()).toBeNull();
		// Only the release of the skip key goes on to the player.
		expect(seen.slice(4)).toEqual(['up RIGHT']);
	});

	test('a key in a list sets no timer for a bar that has already gone', async () => {
		await beginVideo(tracks);
		await settle(5000);
		await press('DOWN');
		const timer = jest.spyOn(window, 'setTimeout');
		down('DOWN');
		up('DOWN');
		expect(timer).not.toHaveBeenCalled();
		timer.mockRestore();
	});

	test('a held key opens a list once and then moves in it, and its release stays here', async () => {
		await beginLive();
		down('LEFT');
		down('LEFT', {repeat: true});
		up('LEFT');
		expect(list()).toBe('channels');
		down('DOWN');
		down('DOWN', {repeat: true});
		up('DOWN');
		expect(focusedItem()).toBe('c2');
		expect(seen).toEqual([]);
	});

	test('an open list keeps its focus when the channel or the guide changes', async () => {
		await beginLive();
		await press('RED DOWN DOWN');
		expect(focusedItem()).toBe('e3');
		change({item: numbered[1]});
		expect(items()[0]).toBe('e0');
		expect(focusedItem()).toBe('e3');
		mockSession.loadGuide.mockResolvedValue({channels: numbered.slice(0, 3), programs: {c0: [sportOf(0)], c1: [sportOf(1)], c2: [sportOf(2)]}});
		await press('RED');
		await settle(31 * MIN);
		await press('RED LEFT RED');
		expect(list()).toBeNull();
		await press('LEFT');
		expect(focusedItem()).toBe('c1');
	});

	test('a channel that did not start is named, and is not an event to go back to', async () => {
		await beginLive();
		await press('RED OK');
		change({item: numbered[0], error: 'Failed to play Channel 1'});
		expect(layer().textContent).toContain('Failed to play Channel 1');
		await press('RED');
		expect($over('[data-go-back]')).toBeNull();
	});

	test('the notice waits for the open list, shows once, and RED goes to its event', async () => {
		const coming = sportOf(5, {Name: 'Live PL: Red Town - E', StartDate: new Date(NOW + 2 * MIN).toISOString()});
		const data = {...guide, programs: {...guide.programs, c5: [coming]}};
		const fastFollow = [{v: 'Red Town', sp: 'Football', lg: 'Premier League', k: 'team', p: 3}, HANDBALL];
		await beginLive({}, {fastFollow}, data);
		await press('LEFT');
		await settle(3 * MIN);
		expect($over('[data-notice]')).toBeNull();
		await press('RETURN');
		expect($over('[data-notice]').textContent).toContain('Red Town has started');
		await press('CHUP');
		expect(seen).toContain('CHUP');
		await press('RED');
		expect(focusedItem()).toBe('e5');
		await press('RETURN');
		await settle(2 * MIN);
		expect($over('[data-notice]')).toBeNull();
	});

	test.each([
		['its event is on the screen', {item: {...channels[5], Type: 'TvChannel'}}, {}],
		['it is off', {}, {fastNotice: false}]
	])('there is no notice over the player when %s', async (name, state, settings) => {
		const coming = sportOf(5, {Name: 'Live PL: Red Town - E', StartDate: new Date(NOW + 2 * MIN).toISOString()});
		const fastFollow = [{v: 'Red Town', sp: 'Football', lg: 'Premier League', k: 'team', p: 3}, HANDBALL];
		await beginLive(state, {fastFollow, ...settings}, {...guide, programs: {...guide.programs, c5: [coming]}});
		for (let i = 0; i < 12; i++) {
			await settle(MIN / 2);
			expect($over('[data-notice]')).toBeNull();
		}
	});
});

describe('the pages and their keys', () => {
	test('the start page is Now, with one focus and a hint', async () => {
		await beginSport();
		expect(pageName()).toBe('now');
		expect(focused().dataset.event).toBe('e0');
		expect(hint()).toMatch(/OK\s*Watch.*CH.*Sport/);
		expect(hint()).not.toMatch(/LEFT|menu|remind/i);
	});

	test('the left side lists the pages and never has the focus', async () => {
		await begin();
		expect($$('[data-page]').map((entry) => entry.dataset.page)).toEqual(['Now', 'Live TV', 'Movies', 'TV Shows', 'Anime', 'Search', 'Settings']);
		for (const [name, label] of [['RED', 'Now'], ['GREEN', 'Live TV'], ['YELLOW', 'Movies']]) {
			await press(`${name} LEFT LEFT`);
			expect($$('[data-page][data-active="true"]').map((entry) => entry.dataset.page)).toEqual([label]);
			expect(focused().closest('[data-page], [data-view]')).toBeNull();
		}
		expect($('[data-menu-item]')).toBeNull();
		expect(openApp).not.toHaveBeenCalled();
	});

	test('BLUE and 0 open their pages at once, and 0 changes between Search and the settings', async () => {
		await begin();
		const seen = [];
		for (const name of ['BLUE', 'BLUE', '0', 'BLUE', 'GREEN', '0', '0', '0']) {
			down(name);
			down(name, {repeat: true});
			seen.push([pageName(), $('[data-page][data-active="true"]').dataset.page]);
			up(name);
			expect($('[data-message]').textContent).toBe('');
		}
		expect(seen).toEqual([
			['shows', 'TV Shows'], ['anime', 'Anime'], ['search', 'Search'], ['shows', 'TV Shows'], ['live', 'Live TV'], ['search', 'Search'],
			['settings', 'Settings'], ['search', 'Search']
		]);
		await settle(1000);
		expect(openApp).not.toHaveBeenCalled();
	});

	test('without an Anime library the left side has six pages', async () => {
		mockSession.loadShows.mockResolvedValue(libraries({anime: null}));
		await begin();
		await press('BLUE BLUE');
		expect($$('[data-page]').map((entry) => entry.dataset.page)).toEqual(['Now', 'Live TV', 'Movies', 'TV Shows', 'Search', 'Settings']);
		expect(pageName()).toBe('shows');
	});

	test('CH walks the second level and shows eight entries at most', async () => {
		mockSession.loadGuide.mockResolvedValue({channels: channels.map((entry, i) => ({...entry, Tags: [`Tag ${i % 12}`]})), programs});
		await begin();
		await press('GREEN CHUP');
		expect($$('[data-view]')).toHaveLength(8);
		expect($('[data-view][data-active="true"]').dataset.view).toBe('Tag 9');
		await press('CHDN CHDN');
		expect($('[data-view][data-active="true"]').dataset.view).toBe('Tag 0');
		expect(focused().closest('[data-channel-row]').dataset.channelRow).toBe('c0');
	});
});

describe('Now', () => {
	test('it shows the events with each side on its own line, the large one first', async () => {
		await beginSport();
		const text = $('[data-fast-page]').textContent;
		expect(text).toMatch(/On now.*Later today/);
		expect($$('[data-big="true"]').map((tile) => tile.dataset.event)).toEqual(['e0']);
		expect(Array.from($('[data-event="e0"]').querySelectorAll('.fast-team'), (team) => team.textContent)).toEqual(['Home 0', 'Away 0']);
		expect($('[data-event="e12"]').dataset.late).toBe('true');
	});

	test('one event on two channels is one tile, and OK watches it', async () => {
		mockSession.loadGuide.mockResolvedValue({channels, programs: {c3: [sportOf(0, {ChannelId: 'c3'})], c4: [sportOf(0, {Id: 'again', ChannelId: 'c4'})]}});
		await begin();
		expect(events()).toEqual(['e0']);
		expect(focused().textContent).toContain('Channel 3 and 1 more');
		await press('OK');
		await settle(50);
		expect(launches()).toEqual([{type: 'channel', channel: channels[3], lineup: [channels[3], channels[4]]}]);
		await leaveApp();
		expect(focused().dataset.event).toBe('e0');
	});

	test('OK on a later event shows it in the guide', async () => {
		await beginSport();
		await press('RIGHT');
		expect(hint()).toMatch(/OK\s*Show in the guide/);
		await press('OK');
		expect(openApp).not.toHaveBeenCalled();
		expect(pageName()).toBe('live');
		expect(focused().textContent).toContain('Home 12 – Away 12');
	});

	test('the followed list of the settings decides what comes first', async () => {
		await beginSport({settings: {fastFollow: [{v: 'Home 7', sp: 'Handball', k: 'team', p: 1}]}});
		expect(focused().dataset.event).toBe('e7');
	});

	test('a title with HTML characters stays text', async () => {
		mockSession.loadGuide.mockResolvedValue({channels, programs: {c0: [sportOf(0, {Name: 'Live Handball: <img src=x id=evil> - B'})]}});
		await begin();
		expect($('[data-fast-page]').textContent).toContain('<img src=x id=evil>');
		expect(document.getElementById('evil')).toBeNull();
	});
});

describe('Live TV', () => {
	test('the time row has two key caps for left and right', async () => {
		await begin();
		await press('GREEN UP');
		expect(Array.from($('[data-hint] > span').querySelectorAll('.fast-cap'), (cap) => cap.textContent)).toEqual(['◀', '▶']);
	});

	test('the open bouquet is not dimmed when nothing is on in it', async () => {
		mockSession.loadGuide.mockResolvedValue({channels, programs: {c0: programs.c0}});
		await begin();
		await press('GREEN CHUP');
		expect($('[data-view="B"]').className).toBe('');
		await press('CHUP');
		expect($('[data-view="B"]').className).toBe('fast-off');
	});

	test('the grid shows the start below each title, and the head tells about a gap', async () => {
		await begin();
		await press('GREEN');
		expect(focused().textContent).toBe('News c020:00');
		expect($('[data-fast-page]').textContent).toMatch(/News c0On now.*20:00 to 21:34.*Channel 0.*60 min left/);
		await press('RIGHT RIGHT');
		expect($('[data-fast-page]').textContent).toContain('No programme');
	});

	test('the legend names only what works where the focus is', async () => {
		await begin();
		await press('GREEN');
		expect(hint()).toMatch(/OK\s*Watch(?! this).*CH.*Bouquet.*Change the time/);
		await press('RIGHT');
		expect(hint()).toContain('Watch this channel now');
		await press('LEFT DOWN');
		expect(hint()).not.toContain('Change the time');
		await press('RIGHT RIGHT RIGHT');
		expect(hint()).toContain('Watch this channel now');
		await press('UP UP');
		expect(hint()).toMatch(/Change the time.*Channels.*Bouquet/);
	});

	test('a bouquet shows a channel without a guide last and dimmed', async () => {
		await begin();
		await press('GREEN CHDN');
		for (let i = 0; i < 39; i++) await press('DOWN');
		const rows = $$('[data-channel-row]').sort((a, b) => parseInt(a.style.top, 10) - parseInt(b.style.top, 10));
		expect(rows[rows.length - 1].dataset.channelRow).toBe('c39');
		expect(rows[rows.length - 1].className).toMatch(/fast-off/);
		expect(rows[0].className).not.toMatch(/fast-off/);
		expect(hint()).toMatch(/OK\s*Watch(?! this)/);
		await press('OK');
		await settle(50);
		expect(launches()).toEqual([expect.objectContaining({type: 'channel', channel: channels[39]})]);
	});

	test('a held OK opens the channel once with the bouquet', async () => {
		await begin();
		await press('GREEN RIGHT DOWN');
		down('OK');
		down('OK', {repeat: true});
		await settle(50);
		down('OK', {repeat: true});
		await settle(50);
		expect(launches()).toEqual([{type: 'channel', channel: channels[1], lineup: channels.filter((channel) => channel.Id !== 'c39')}]);
	});
});

describe('a guide without any programme', () => {
	const empty = {channels, programs: {}};

	test('every channel is listed by name and OK watches it', async () => {
		mockSession.loadGuide.mockResolvedValue(empty);
		await begin();
		await press('GREEN');
		expect($('[data-fast-page]').textContent).toMatch(/No guide data.*Jellyfin has no programme list.*tries again every minute/);
		expect(focused().textContent).toBe('Channel 0No programme data');
		expect(hint()).toMatch(/^OK\s*Watch\s*CH ▲▼\s*Bouquet$/);
		expect($('.fast-jumps').style.display).toBe('none');
		expect($('.fast-now').style.display).toBe('none');
		await press('CHDN DOWN OK');
		await settle(50);
		expect(launches()).toEqual([{type: 'channel', channel: channels[1], lineup: channels.slice(0, 40)}]);
	});

	test('it is asked for again each minute until programmes come', async () => {
		mockSession.loadGuide.mockResolvedValue(empty);
		await begin();
		const asked = () => mockSession.loadGuide.mock.calls.length;
		const first = asked();
		await settle(61000);
		expect(asked()).toBe(first + 1);
		mockSession.loadGuide.mockResolvedValue({channels, programs});
		await settle(60000);
		expect(asked()).toBe(first + 2);
		await settle(10 * MIN);
		expect(asked()).toBe(first + 2);
	});
});

describe('speed', () => {
	test('few rows and tiles are in the page after any key', async () => {
		await beginSport();
		for (let i = 0; i < 40; i++) {
			await press(i < 20 ? 'DOWN' : 'RIGHT DOWN');
			expect($$('[data-event]').length).toBeLessThanOrEqual(30);
		}
		await press('GREEN');
		for (let i = 0; i < 20; i++) {
			await press('DOWN');
			expect($$('[data-channel-row]').length).toBeLessThanOrEqual(15);
		}
		await press('YELLOW CHDN');
		for (let i = 0; i < 20; i++) {
			await press('DOWN');
			expect($$('[data-row]').length).toBeLessThanOrEqual(5);
		}
		await press('CHDN');
		expect($$('[data-row]').length).toBeLessThanOrEqual(7);
	});

	test('a move between two tiles adds and removes nothing in them', async () => {
		await beginSport();
		const changes = [];
		const observer = new window.MutationObserver((list) => changes.push(...list));
		observer.observe($('.fast-board'), {subtree: true, childList: true});
		await press('DOWN RIGHT UP');
		observer.disconnect();
		expect(changes).toEqual([]);
	});

	test('a move in a row changes only the two cards and the place of the row', async () => {
		await begin();
		await toMovies();
		await settle(200);
		const cards = $$('[data-card]');
		const changes = [];
		const observer = new window.MutationObserver((list) => changes.push(...list));
		observer.observe($('.fast-shelf'), {subtree: true, childList: true, attributes: true, characterData: true});
		await press('RIGHT RIGHT RIGHT RIGHT RIGHT RIGHT');
		observer.disconnect();
		expect(changes.filter((change) => change.type !== 'attributes')).toEqual([]);
		const touched = changes.map((change) => (change.target.dataset.card ? change.attributeName : `row ${change.attributeName}`));
		expect(Array.from(new Set(touched)).sort()).toEqual(['data-focus', 'row style']);
		expect($$('[data-card]')).toEqual(cards);
	});

	test('the backdrop waits until a held key is released', async () => {
		await begin();
		await toMovies();
		await settle(1000);
		const before = $('[data-backdrop]').dataset.backdrop;
		down('RIGHT');
		await settle(460);
		for (let i = 0; i < 4; i++) {
			down('RIGHT');
			await settle(108);
		}
		await settle(300);
		expect($('[data-backdrop]').dataset.backdrop).toBe(before);

		up('RIGHT');
		await settle(300);
		expect($('[data-backdrop]').dataset.backdrop).toContain(`/Items/${focused().dataset.card}/`);
		expect($('[data-backdrop]').dataset.backdrop).not.toBe(before);
	});

	test('the backdrop follows once the focus rests', async () => {
		await begin();
		await toMovies();
		await settle(200);
		const backdrop = $('[data-backdrop]');
		const before = backdrop.dataset.backdrop;
		const changes = [];
		const observer = new window.MutationObserver((list) => changes.push(...list));
		observer.observe(backdrop, {attributes: true});
		for (let i = 0; i < 10; i++) {
			down('RIGHT');
			up('RIGHT');
			await settle(i < 9 ? 100 : 149);
			expect(backdrop.dataset.backdrop).toBe(before);
		}
		await settle(1);
		expect(backdrop.dataset.backdrop).toContain('/Items/m10/Images/Backdrop?maxWidth=1280&quality=70');
		await settle(500);
		expect(changes).toHaveLength(1);
		observer.disconnect();
	});

	test('a held arrow moves once for each frame', async () => {
		window.MessageChannel = global.MessageChannel = class {
			constructor () {
				this.port1 = {};
				this.port2 = {postMessage: () => setTimeout(() => this.port1.onmessage(), 0)};
			}
		};
		paceArrowKeys();
		await begin();
		await toMovies();
		const first = Number(focused().dataset.card.slice(1));
		down('RIGHT');
		for (let i = 0; i < 5; i++) down('RIGHT', {repeat: true});
		expect(focused().dataset.card).toBe(`m${first + 1}`);
		await settle(50);
		down('RIGHT', {repeat: true});
		expect(focused().dataset.card).toBe(`m${first + 2}`);
		up('RIGHT');
		delete window.MessageChannel;
	});

	test('INFO shows and hides the times, BLUE does not', async () => {
		await begin();
		await press('BLUE RED');
		expect($('[data-speed]')).toBeNull();
		await press('DOWN INFO');
		await settle(50);
		expect($('[data-speed]').textContent).toMatch(/start\s+\d+ ms\nkey\s+median \d+\s+p95 \d+\s+worst \d+\s+count \d+\npage .*\napp /);
		await press('INFO');
		expect($('[data-speed]')).toBeNull();
		expect(summary([1, 2, 3, 4, 100])).toMatchObject({median: 3, worst: 100, count: 5});
		expect(summary([])).toMatchObject({median: 0, count: 0});
	});
});

describe('movies', () => {
	test('the pictures have the sizes the server keeps, and a title is only text', async () => {
		mockSession.loadMovies.mockResolvedValue([parseMovie(rawMovie(1, {Name: '<img src=x id=evil>'})), parseMovie(rawMovie(2))]);
		await begin();
		await toMovies();
		expect($('[data-card="m1"] img').src).toBe('http://server/Items/m1/Images/Primary?fillWidth=214&fillHeight=321&quality=80&tag=p');
		expect(root.textContent).toContain('<img src=x id=evil>');
		expect(document.getElementById('evil')).toBeNull();
		await settle(200);
		expect($('img[src*="/Logo?"]').src).toContain('maxWidth=620&maxHeight=128');
	});

	test('a title page loads its own details and keeps its actions without them', async () => {
		await begin();
		await toTitle();
		expect(hint()).toMatch(/RETURN\s*Back/);
		expect(mockSession.loadDetails.mock.calls).toEqual([['m0']]);
		expect($$('[data-row]').map((row) => row.dataset.row)).toEqual(['', 'Cast', 'Similar in your library']);
		await press('DOWN OK');
		expect($('[data-fast-page="person"]')).not.toBeNull();
		expect(focused().dataset.card).toBe('m3');
		await press('RETURN RETURN');
		mockSession.loadDetails.mockRejectedValue(new Error('no'));
		await press('RIGHT OK');
		expect(focused().textContent).toBe('Play');
		await press('OK');
		await settle(50);
		expect(launches()).toEqual([{type: 'play', item: expect.objectContaining({Id: 'm1'}), resume: false, options: {startPositionTicks: 0}}]);
	});

	test('a mark is sent once, and the old label comes back when the server refuses', async () => {
		await begin();
		await toTitle();
		await press('RIGHT OK');
		expect(mockApi.setWatched.mock.calls).toEqual([['m0', true]]);
		expect(focused().textContent).toBe('Mark as not watched');
		mockApi.setFavorite.mockRejectedValue(new Error('no'));
		await press('RIGHT OK');
		expect(mockApi.setFavorite.mock.calls).toEqual([['m0', true]]);
		expect(focused().textContent).toBe('Add to favourites');
		expect($('[data-message]').textContent).toBe('That did not work. Try again.');
	});
});

describe('the backdrop', () => {
	test('a title page gets its own scrim over the same picture', async () => {
		jest.spyOn(window.HTMLElement.prototype, 'onload', 'set').mockImplementation(function (run) {
			if (run) setTimeout(() => run.call(this), 0);
		});
		await begin();
		await press('YELLOW CHDN');
		await settle(300);
		// jsdom keeps no gradient, so the writes are recorded.
		const written = [];
		Object.defineProperty($('[data-backdrop]').nextSibling.style, 'background', {set: (value) => {
			written.push(value);
		}, get: () => ''});
		await press('OK');
		await settle(300);
		expect(written).toEqual([expect.stringContaining(',.93)')]);
	});
});

describe('All movies', () => {
	const boxes = [{id: 'b1', title: 'Box', items: ['m0', 'm1', 'm2']}];
	const toAll = () => press('YELLOW CHDN');

	test('it shows the number of titles and offers what works there', async () => {
		await begin();
		await toAll();
		expect(focused().dataset.card).toBe('m0');
		expect($('[data-fast-page]').textContent).toContain('All movies226');
		expect(hint()).toMatch(/OK\s*Open.*Filter.*Sort: A to Z.*Letter.*View/);
		expect(hint()).not.toContain('All genres');
		await press('DOWN');
		expect(hint()).not.toContain('Filter');
		await press('UP UP');
		expect(focused().dataset.card).toBe('genre');
		expect(hint()).toMatch(/OK\s*Change/);
		await press('OK');
		expect(focused().dataset.choice).toBe('All');
		expect(hint()).toMatch(/^OK\s*Select\s*RETURN\s*Close$/);
		await press('DOWN OK');
		expect($('[data-choice]')).toBeNull();
		expect(hint()).toContain('All genres');
	});

	test('no match leaves a text and the filter bar', async () => {
		mockSession.loadMovies.mockResolvedValue([parseMovie(rawMovie(1))]);
		await begin();
		await toAll();
		await press('UP RIGHT RIGHT OK DOWN DOWN OK');
		expect($('[data-empty]').textContent).toBe('Nothing matches these filters');
		expect(focused().dataset.card).toBe('show');
	});

	test.each([[{}, '3', 1], [{fastCollections: 'one'}, '3', 1], [{fastCollections: 'each'}, undefined, 3]])(
		'with %j a collection has one poster or each title its own', async (settings, badge, posters) => {
			mockSession.loadBoxes.mockResolvedValue(boxes);
			mockSession.loadMovies.mockResolvedValue([0, 1, 2].map((i) => parseMovie(rawMovie(i))));
			await begin({settings});
			await toAll();
			expect($$('[data-row=""] [data-card]').slice(3)).toHaveLength(posters);
			expect($('[data-badge]')?.dataset.badge).toBe(badge);
		});

	test('a change of the setting counts after the full app, without a restart', async () => {
		mockSession.loadBoxes.mockResolvedValue(boxes);
		await begin();
		await toAll();
		await press(OPEN_APP);
		await settle(50);
		mockSession.restoreSession.mockResolvedValue({status: 'ok', user: {Id: 'u1'}, settings: {fastCollections: 'each'}});
		await leaveApp();
		expect(mockSession.loadShows).toHaveBeenCalledTimes(2);
		await toAll();
		expect($('[data-badge]')).toBeNull();
		expect(focused().dataset.card).toBeDefined();
	});

	test('Genres asks for posters in the size the server keeps', async () => {
		await begin();
		await press('YELLOW CHDN CHDN');
		expect(focused().textContent).toBe('Drama226 titles');
		expect(focused().querySelector('img').src).toContain('fillWidth=214&fillHeight=321');
	});
});

describe('the way into the full app and back', () => {
	test('after the player the place is the same and the progress is new', async () => {
		await begin();
		await toMovies();
		await press('RIGHT RIGHT OK OK');
		await settle(50);
		expect(launches()[0]).toMatchObject({type: 'play', item: {Id: 'm2'}, resume: false});
		expect(root.style.display).toBe('none');
		const page = root.innerHTML;
		await press('DOWN RIGHT');
		expect(root.innerHTML).toBe(page);

		mockSession.loadDetails.mockClear().mockResolvedValue({cast: [], similar: [], raw: {UserData: {PlaybackPositionTicks: 40 * TICKS}}});
		down('RETURN');
		openApp.mock.calls[0][0].onExit();
		await settle(50);
		expect(root.style.display).toBe('');
		down('RETURN', {repeat: true});
		expect($('[data-fast-page="title"]')).not.toBeNull();
		up('RETURN');
		expect(mockSession.loadDetails.mock.calls).toEqual([['m2']]);
		expect($('[data-card="continue"]').textContent).toBe('Continue, 60 min left');

		await press('RETURN');
		expect(focused().dataset.card).toBe('m2');
		expect(focused().querySelector('.fast-bar i').style.width).toBe('40%');
	});

	test('a full app that fails to open leaves the page usable', async () => {
		openApp.mockRejectedValue(new Error('chunk'));
		await begin();
		await press('GREEN OK');
		await settle(50);
		expect(root.style.display).toBe('');
		expect($('[data-message]').textContent).toBe('That did not open. Try again.');
		await press('DOWN');
		expect(focused().textContent).toContain('News c1');
	});

	test('an account that gets a PIN meanwhile stays in the full app', async () => {
		await begin();
		await press('GREEN OK');
		await settle(50);
		mockSession.restoreSession.mockResolvedValue({status: 'app'});
		await leaveApp();
		expect(openApp).toHaveBeenCalledTimes(2);
		expect(openApp.mock.calls[1][0]?.onExit).toBeUndefined();
		expect(root.style.display).toBe('none');
	});

	test('without an answer after the player the pages stay, and a later refusal ends them', async () => {
		await begin();
		await press('GREEN OK');
		await settle(50);
		mockSession.restoreSession.mockResolvedValue({status: 'offline', user: {Id: 'u1'}, settings: {}});
		await leaveApp();
		expect(openApp).toHaveBeenCalledTimes(1);
		await press('DOWN');
		expect(focused().textContent).toContain('News c1');
		mockSession.restoreSession.mockResolvedValue({status: 'app'});
		await settle(61000);
		expect(openApp).toHaveBeenCalledTimes(2);
		expect(openApp.mock.calls[1][0]?.onExit).toBeUndefined();
	});

	test('a link from the phone opens the full app, which gets the socket for itself', async () => {
		await begin();
		expect(mockSocket.open && mockRemote.bound).toBe(true);
		openApp.mockImplementation(() => {
			expect(mockSocket.open || mockRemote.bound).toBe(false);
			return Promise.resolve(unmount);
		});
		const link = {videoId: 'dQw4w9WgXcQ'};
		expect(mockRemote.ref.current.playYouTube(link)).toBe(true);
		await settle(50);
		await leaveApp();
		expect(mockSocket.open && mockRemote.bound).toBe(true);
		mockRemote.ref.current.playItems(['m1'], {startIndex: 0});
		await settle(50);
		await leaveApp();
		mockRemote.ref.current.goToSearch('search');
		await settle(50);
		expect(launches()).toEqual([
			{type: 'remote', name: 'playYouTube', args: [link]},
			{type: 'remote', name: 'playItems', args: [['m1'], {startIndex: 0}]},
			{type: 'remote', name: 'goToSearch', args: ['search']}
		]);
	});

	test('a title watched on another device changes here too', async () => {
		await begin();
		await toMovies();
		mockSocket.listeners.forEach((listener) => listener({
			MessageType: 'UserDataChanged', Data: {UserId: 'u1', UserDataList: [{ItemId: 'm0', PlaybackPositionTicks: 50 * TICKS}]}
		}));
		await settle(20);
		expect($$('[data-row]').map((row) => row.dataset.row)).toContain('Continue');
	});
});

describe('RETURN and EXIT', () => {
	test('a second RETURN within three seconds closes the app', async () => {
		await begin();
		await press('RETURN');
		expect($('[data-message]').textContent).toBe('Press RETURN again to close Moonfin');
		await settle(3100);
		expect($('[data-message]').textContent).toBe('');
		await press('RETURN');
		expect(mockExitApp).not.toHaveBeenCalled();
		await press('RETURN');
		expect(mockExitApp).toHaveBeenCalledTimes(1);
	});

	test('the settings can close at once or never', async () => {
		await begin({settings: {exitConfirmation: false}});
		await press('RETURN');
		expect(mockExitApp).toHaveBeenCalledTimes(1);
	});

	test('a stored hubEnabled changes nothing', async () => {
		await begin({settings: {hubEnabled: true}});
		await press('RETURN');
		expect($('[data-message]').textContent).toBe('Press RETURN again to close Moonfin');
		expect(mockExitApp).not.toHaveBeenCalled();
		await press('RETURN');
		expect(mockExitApp).toHaveBeenCalledTimes(1);
	});

	test('it says so first on every page at the top, and goes back to it from below', async () => {
		await begin();
		await press('YELLOW RIGHT CHDN RETURN');
		expect(pageName()).toBe('movies');
		expect(focused().dataset.card).toBe('m1');
		await press('RETURN');
		expect($('[data-message]').textContent).toBe('Press RETURN again to close Moonfin');
	});

	test.each(['EXIT', 'GUIDE'])('%s goes to Live TV', async (name) => {
		await begin();
		await toTitle();
		await press(name);
		expect($('[data-fast-page="live"]')).not.toBeNull();
		expect(mockExitApp).not.toHaveBeenCalled();
	});
});

const card = (id) => $(`[data-card="${id}"]`);
const rowTitles = () => $$('[data-row]').map((row) => row.dataset.row);
const message = () => $('[data-message]').textContent;
const later = () => {
	const wait = {};
	wait.promise = new Promise((resolve, reject) => Object.assign(wait, {resolve, reject}));
	return wait;
};
const userData = (entries) => mockSocket.listeners.forEach((listener) => listener({
	MessageType: 'UserDataChanged', Data: {UserId: 'u1', UserDataList: entries}
}));

describe('TV Shows', () => {
	test('the overview shows the next episode with its show, and the head tells about it', async () => {
		await begin();
		await press('BLUE');
		expect(rowTitles()).toEqual(['Next episode', 'More with new episodes', 'New in the library']);
		expect(focused().textContent).toBe('Show 0Season 1, episode 2');
		expect(focused().querySelector('.fast-bar i').style.width).toBe('25%');
		expect($('.fast-facts').textContent).toBe('Season 1, episode 2  ·  Part 2  ·  40 minAbout e2');
		expect(hint()).toMatch(/OK\s*Open.*CH.*View/);
		await press('DOWN');
		expect($('.fast-facts').textContent).toContain('3 new episodes  ·  2000  ·  ★ 5.0  ·  Drama');
		await press('CHDN');
		expect($('[data-fast-page]').textContent).toContain('All shows3');
	});

	test('the page waits for its shows, and they come without a key', async () => {
		const first = later();
		mockSession.loadMovies.mockReturnValue(new Promise(() => {}));
		mockSession.loadShows.mockReturnValue(first.promise);
		await begin();
		expect(mockSession.loadShows).not.toHaveBeenCalled();
		await press('BLUE');
		expect(emptyText()).toBe('The shows are not loaded yet');
		expect(focused()).toBe($('[data-empty]'));
		await press('BLUE');
		expect(emptyText()).toBe('The anime are not loaded yet');
		expect(mockSession.loadShows).toHaveBeenCalledTimes(1);
		first.resolve(libraries());
		await settle(0);
		expect(focused().dataset.card).toBe('s9');
	});

	test('an error is named and the shows are asked for again', async () => {
		mockSession.loadShows.mockRejectedValue(new Error('500'));
		await begin();
		await press('BLUE');
		expect(emptyText()).toBe('The shows did not load. Trying again.');
		mockSession.loadShows.mockResolvedValue(libraries({shows: [], next: []}));
		await settle(60000);
		expect(emptyText()).toBe('Nothing here yet');
	});

	test('the show page has one button, seasons and episodes, and plays an episode', async () => {
		await begin();
		await press('BLUE OK');
		expect(openApp).not.toHaveBeenCalled();
		expect(mockSession.loadShow.mock.calls).toEqual([['s0']]);
		expect(focused().textContent).toBe('Continue season 1, episode 2');
		expect($('.fast-facts').textContent).toContain('3 new episodes  ·  2000  ·  2 seasons');
		await press('DOWN');
		expect(focused().textContent).toBe('Season 13');
		expect(focused().dataset.current).toBe('true');
		await press('DOWN');
		expect(focused().textContent).toBe('2. Part 240 min');
		expect($('.fast-facts').textContent).toContain('Season 1, episode 2  ·  Part 2');
		expect(card('e1').dataset.played).toBe('true');
		expect(card('e1').querySelector('img').src).toBe('http://server/Items/e1/Images/Primary?fillWidth=376&fillHeight=212&quality=75&tag=p');
		expect(card('e2').querySelector('img').src).toBe('http://server/Items/s0/Images/Backdrop?fillWidth=376&fillHeight=212&quality=75&tag=b');
		expect(hint()).toMatch(/OK\s*Play.*RETURN\s*Back/);
		await press('RIGHT OK');
		await settle(50);
		expect(launches()).toEqual([{type: 'play', item: rawEpisodes[2], resume: false, options: {startPositionTicks: 0}}]);
	});

	test('after the player the same episode has the focus and the show is new', async () => {
		await begin();
		await press('BLUE OK DOWN DOWN OK');
		await settle(50);
		expect(launches()).toEqual([{type: 'play', item: rawEpisodes[1], resume: true, options: undefined}]);
		const seen = rawEpisodes.map((raw) => ({...raw, UserData: {Played: raw.Id !== 'e4'}}));
		mockSession.loadShow.mockResolvedValue(showWith(seen, 'e4'));
		await leaveApp();
		expect(focused().dataset.card).toBe('e2');
		expect(focused().dataset.played).toBe('true');
		expect(mockSession.loadShows).toHaveBeenCalledTimes(2);
		await press('UP UP');
		expect(focused().textContent).toBe('Play season 2, episode 1');
		expect($('[data-current="true"]').textContent).toBe('Season 13');
	});

	test('the answer that was asked for last stays', async () => {
		const [first, second] = [later(), later()];
		mockSession.loadShow.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
		await begin();
		await press('BLUE OK');
		expect(focused().textContent).toBe('Play');
		await press('OK');
		expect(message()).toBe('The episodes are not loaded yet');
		second.resolve(showWith(rawEpisodes, 'e3'));
		await settle(0);
		first.resolve(showWith(rawEpisodes, 'e4'));
		await settle(0);
		expect(focused().textContent).toBe('Play season 1, episode 3');
		expect(openApp).not.toHaveBeenCalled();
	});

	test('a reload of the shows follows one that still runs', async () => {
		const first = later();
		mockSession.loadShows.mockReturnValueOnce(first.promise);
		await begin();
		await press(OPEN_APP);
		await settle(50);
		await leaveApp();
		expect(mockSession.loadShows).toHaveBeenCalledTimes(1);
		first.resolve(libraries({shows: []}));
		await settle(2000);
		expect(mockSession.loadShows).toHaveBeenCalledTimes(2);
		await press('BLUE');
		expect(card('s0')).not.toBeNull();
	});

	test('episodes that did not load are named and asked for again', async () => {
		mockSession.loadShow.mockRejectedValueOnce(new Error('no'));
		await begin();
		await press('BLUE OK');
		expect(message()).toBe('The episodes did not load');
		await press('OK');
		expect(focused().textContent).toBe('Continue season 1, episode 2');
	});

	test('a watched show is sent once and read again, and a refusal takes the mark back', async () => {
		await begin();
		await press('BLUE OK RIGHT OK');
		expect(mockApi.setWatched.mock.calls).toEqual([['s0', true]]);
		expect(focused().textContent).toBe('Mark as not watched');
		expect($('.fast-facts').textContent).toMatch(/^Watched/);
		expect(mockSession.loadShow).toHaveBeenCalledTimes(2);
		await press('BLUE BLUE BLUE');
		expect(rowTitles()).not.toContain('Next episode');
		mockApi.setWatched.mockRejectedValue(new Error('no'));
		await press('OK RIGHT OK');
		expect(focused().textContent).toBe('Mark as watched');
		expect($('.fast-facts').textContent).toMatch(/^3 new episodes/);
		expect(message()).toBe('That did not work. Try again.');
	});

	test('an episode watched on another device changes here too', async () => {
		await begin();
		await press('BLUE OK DOWN DOWN');
		userData([{ItemId: 'e2', Played: true, PlaybackPositionTicks: 0}, {ItemId: 'e3', PlaybackPositionTicks: 20 * TICKS}]);
		await settle(20);
		expect(focused().dataset).toMatchObject({card: 'e2', played: 'true'});
		expect(card('e3').querySelector('.fast-bar i').style.width).toBe('50%');
	});

	test('marks and messages stay when an older answer of the server comes after them', async () => {
		const shows = later();
		const title = later();
		await begin();
		await press(OPEN_APP);
		await settle(50);
		mockSession.loadShows.mockReturnValue(shows.promise);
		mockSession.loadShow.mockReturnValue(title.promise);
		await leaveApp();
		await press('BLUE OK RIGHT RIGHT OK');
		userData([{ItemId: 'e3', Played: true}, {ItemId: 's0', UnplayedItemCount: 1}]);
		title.resolve(showWith(rawEpisodes, 'e2', {raw: {UserData: {IsFavorite: false, UnplayedItemCount: 3}}}));
		await settle(20);
		shows.resolve(libraries());
		await settle(2000);
		expect(focused().textContent).toBe('Remove favourite');
		expect($('.fast-facts').textContent).toMatch(/^1 new episode /);
		await press('DOWN DOWN');
		expect(card('e3').dataset.played).toBe('true');
	});

	test('an older answer does not bring the next episode of a watched show back', async () => {
		const shows = later();
		await begin();
		await press(OPEN_APP);
		await settle(50);
		mockSession.loadShows.mockReturnValue(shows.promise);
		await leaveApp();
		await press('BLUE OK RIGHT OK');
		shows.resolve(libraries());
		await settle(2000);
		expect(focused().textContent).toBe('Mark as not watched');
		await press('RETURN');
		expect(rowTitles()).not.toContain('Next episode');
	});

	test('a refused watched mark leaves the next episode of the show', async () => {
		const taken = later();
		mockApi.setWatched.mockReturnValue(taken.promise);
		await begin();
		await press('BLUE OK RIGHT OK RETURN');
		expect(rowTitles()).not.toContain('Next episode');
		taken.reject(new Error('no'));
		await settle(20);
		expect(card('e2')).not.toBeNull();
	});

	test('a mark stays when a request overtakes it on the way to the server', async () => {
		const taken = later();
		mockApi.setFavorite.mockReturnValueOnce(taken.promise);
		await begin();
		await press('BLUE OK RIGHT RIGHT OK');
		mockSession.loadShow.mockResolvedValue(showWith(rawEpisodes, 'e2', {raw: {UserData: {IsFavorite: false}}}));
		await press('RETURN OK RIGHT RIGHT');
		expect(focused().textContent).toBe('Remove favourite');
		taken.resolve({});
		await settle(20);
		expect(focused().textContent).toBe('Remove favourite');
		await press('RETURN OK RIGHT RIGHT');
		expect(focused().textContent).toBe('Add to favourites');
	});

	test('the open season follows a new answer until the viewer goes below the buttons', async () => {
		const answer = (id) => mockSession.loadShow.mockResolvedValue(showWith(rawEpisodes, id));
		const season = () => $('[data-current="true"]').dataset.card;
		await begin();
		await press('BLUE OK RETURN');
		answer('e4');
		await press('OK');
		expect(focused().textContent).toBe('Play season 2, episode 1');
		expect(season()).toBe('season-2');
		await press('OK');
		await settle(50);
		answer('e3');
		await leaveApp();
		expect(focused().textContent).toBe('Play season 1, episode 3');
		expect(season()).toBe('season-2');
	});

	test('a favourite movie stays one when its details come later', async () => {
		const title = later();
		mockSession.loadDetails.mockReturnValue(title.promise);
		await begin();
		await toTitle();
		await press('RIGHT RIGHT OK');
		title.resolve({cast: [], similar: [], raw: {UserData: {IsFavorite: false}}});
		await settle(20);
		expect(focused().textContent).toBe('Remove favourite');
	});

	test('a title answer newer than the list keeps its user data', async () => {
		const shows = later();
		await begin();
		await press(OPEN_APP);
		await settle(50);
		mockSession.loadShows.mockReturnValue(shows.promise);
		await leaveApp();
		mockSession.loadShow.mockResolvedValue(showWith(rawEpisodes, 'e2', {raw: {UserData: {UnplayedItemCount: 2}}}));
		await press('BLUE OK');
		shows.resolve(libraries());
		await settle(2000);
		expect($('.fast-facts').textContent).toMatch(/^2 new episodes/);
	});

	test('a show is read again each time its page opens, with the known episodes until then', async () => {
		await begin();
		await press('BLUE OK RETURN');
		const again = later();
		mockSession.loadShow.mockReturnValue(again.promise);
		await press('OK');
		expect(focused().textContent).toBe('Continue season 1, episode 2');
		again.resolve(showWith([rawEpisodes[0], rawEpisode('e2', 1, 2, {UserData: {Played: true}}), rawEpisodes[2]], 'e3'));
		await settle(20);
		expect(focused().textContent).toBe('Play season 1, episode 3');
	});

	test('the focus follows the show in Next episode, and a watched episode leaves the row', async () => {
		const other = parseEpisode(rawEpisode('x1', 1, 1, {SeriesId: 's1'}));
		mockSession.loadShows.mockResolvedValue(libraries({next: [other, parseEpisode(rawEpisodes[1])]}));
		await begin();
		await press('BLUE RIGHT OK OK');
		await settle(50);
		mockSession.loadShows.mockResolvedValue(libraries({next: [parseEpisode(rawEpisodes[2]), other]}));
		await leaveApp();
		await settle(2000);
		await press('RETURN');
		expect(focused().dataset.card).toBe('e3');
		userData([{ItemId: 'e3', Played: true}]);
		await settle(20);
		expect(card('e3')).toBeNull();
		expect(focused().dataset.card).toBe('x1');
	});

	test('late next episodes are added, but not over those of a newer answer', async () => {
		const lates = [];
		mockSession.loadShows.mockImplementation((onLate) => {
			lates.push(onLate);
			return Promise.resolve({shows: libraries().shows, anime: null});
		});
		await begin();
		await press('BLUE');
		expect(rowTitles()).not.toContain('Next episode');
		lates[0]({next: [parseEpisode(rawEpisodes[1])]});
		await settle(2000);
		expect(focused().dataset.card).toBe('e2');
		await press(`BLUE ${OPEN_APP}`);
		await settle(50);
		await leaveApp();
		await settle(2000);
		expect(lates).toHaveLength(2);
		lates[1]({next: [parseEpisode(rawEpisodes[2])]});
		await settle(2000);
		lates[0]({next: [parseEpisode(rawEpisodes[1])]});
		await settle(2000);
		await press('BLUE');
		expect(card('e3')).not.toBeNull();
		expect(card('e2')).toBeNull();
	});

	test('late next episodes do not take the focus from a viewer who has moved', async () => {
		let onLate;
		mockSession.loadShows.mockImplementation((late) => {
			onLate = late;
			return Promise.resolve({shows: libraries().shows, anime: null});
		});
		await begin();
		await press('BLUE RIGHT');
		onLate({next: [parseEpisode(rawEpisodes[1])]});
		await settle(2000);
		expect(rowTitles()[0]).toBe('Next episode');
		expect(focused().closest('[data-row]').dataset.row).toBe('More with new episodes');
	});

	test('a long season has few cards in the page, and each one gets the focus once', async () => {
		mockSession.loadShow.mockResolvedValue(showWith(Array.from({length: 64}, (_, i) => rawEpisode(`x${i + 1}`, 1, i + 1))));
		await begin();
		await press('BLUE OK DOWN');
		const walk = async (name) => {
			const seen = [focused().dataset.card];
			for (let i = 0; i < 63; i++) {
				await press(name);
				seen.push(focused().dataset.card);
				expect(focused().parentNode.children.length).toBeLessThanOrEqual(12);
			}
			return seen;
		};
		const all = Array.from({length: 64}, (_, i) => `x${i + 1}`);
		expect(await walk('RIGHT')).toEqual(all);
		expect(await walk('LEFT')).toEqual(all.reverse());
	});

	test('the backdrop waits for the release of a held key and then for 150 ms of rest', async () => {
		await begin();
		await press('BLUE DOWN');
		await settle(1000);
		const backdrop = () => $('[data-backdrop]').dataset.backdrop;
		expect(backdrop()).toContain('/Items/s1/');
		down('RIGHT');
		await settle(460);
		down('RIGHT', {repeat: true});
		await settle(300);
		expect(focused().dataset.card).toBe('s2');
		expect(backdrop()).toContain('/Items/s1/');
		up('RIGHT');
		await settle(149);
		expect(backdrop()).toContain('/Items/s1/');
		await settle(1);
		expect(backdrop()).toContain('/Items/s2/');
	});

	test('a move in the overview adds nothing, and names with HTML characters stay text', async () => {
		const evil = '<img src=x id=evil>';
		mockSession.loadShows.mockResolvedValue(libraries({
			shows: [0, 1, 2].map((i) => parseMovie(rawShow(i, {Name: evil}))),
			next: [0, 1, 2].map((i) => parseEpisode(rawEpisode(`n${i}`, 1, 1, {SeriesId: `s${i}`, Name: evil})))
		}));
		await begin();
		await press('BLUE');
		const changes = [];
		const observer = new window.MutationObserver((list) => changes.push(...list));
		observer.observe($('.fast-shelf'), {subtree: true, childList: true});
		await press('RIGHT RIGHT LEFT');
		observer.disconnect();
		expect(changes).toEqual([]);
		expect($('[data-fast-page]').textContent).toContain(evil);
		expect(document.getElementById('evil')).toBeNull();
	});
});

describe.each([
	['TV Shows', 'BLUE', 'shows'], ['All shows', 'BLUE CHDN', 'all'], ['an open filter', 'BLUE CHDN UP OK', 'all'],
	['Genres', 'BLUE CHDN CHDN', 'genres'], ['a show page', 'BLUE OK', 'title'], ['Anime', 'BLUE BLUE', 'anime'], ['Search', '0 2', 'search']
])('from %s', (name, way, page) => {
	test('the page keys go to their pages and never to the full app', async () => {
		await begin();
		for (const [key, target] of [['RED', 'now'], ['GREEN', 'live'], ['YELLOW', 'movies'], ['EXIT', 'live'], ['GUIDE', 'live']]) {
			await press(`RED ${way}`);
			expect(pageName()).toBe(page);
			expect($$('[data-choice]').length > 0).toBe(name === 'an open filter');
			await press(key);
			expect(pageName()).toBe(target);
			expect($$('[data-choice]')).toHaveLength(0);
			focused();
		}
		await settle(1000);
		expect(openApp).not.toHaveBeenCalled();
	});

	test('a video from the phone opens the full app once', async () => {
		await begin();
		await press(way);
		expect(pageName()).toBe(page);
		mockRemote.ref.current.playYouTube({videoId: 'abc'});
		await settle(50);
		expect(launches()).toEqual([{type: 'remote', name: 'playYouTube', args: [{videoId: 'abc'}]}]);
	});
});

describe('Search', () => {
	const brave = () => mockSession.loadMovies.mockResolvedValue([parseMovie(rawMovie(1, {Name: 'Brave'}))]);
	const typed = () => $('[data-typed]').textContent;

	test('it opens empty and explains how to type', async () => {
		await begin();
		await press('0');
		expect(typed()).toBe('Search');
		expect($$('[data-key]').map((entry) => entry.textContent)).toEqual([
			'1Delete', '2abc', '3def', '4ghi', '5jkl', '6mno', '7pqrs', '8tuv', '9wxyz'
		]);
		expect(focused().dataset.key).toBe('1');
		expect(emptyText()).toBe('Press each number once. For “Brave”, press 2 7 2 8 3.\nYou find movies, shows, anime, people, teams and TV programmes.');
		expect(hint()).toMatch(/^2–9\s*Type\s*1\s*Delete$/);
		expect($('[data-view]')).toBeNull();
	});

	test('typing shows the letters and the results without a request', async () => {
		brave();
		await begin();
		await press('0');
		await settle(2000);
		const requests = () => Object.values(mockSession).map((mock) => mock.mock.calls.length);
		const before = requests();
		await press('2 7 2');
		expect(typed()).toBe('2abc7pqrs2abc');
		expect(rowTitles()).toEqual(['Movies, shows and anime', 'People']);
		expect($('[data-note]').textContent).toBe('');
		expect(hint()).toMatch(/Results/);
		await press('DOWN');
		expect(focused().dataset.card).toBe('m1');
		expect(hint()).toMatch(/^OK\s*Open\s*1\s*Delete\s*2–9\s*Type$/);
		await press('DOWN');
		expect(focused().textContent).toBe('Al Bravo2 titles');
		await press('9 9');
		expect(emptyText()).toBe('Nothing found. Press 1 to delete the last letter.');
		expect(hint()).not.toMatch(/Results/);
		expect(requests()).toEqual(before);
		expect(mockSession.loadActors).toHaveBeenCalledTimes(1);
	});

	test('all rows of results are there while the focus is on the keys', async () => {
		brave();
		await begin({settings: {fastFollow: undefined}});
		await press('0');
		await settle(2000);
		await press('2');
		expect(focused().dataset.key).toBe('1');
		expect(rowTitles()).toEqual(['Movies, shows and anime', 'Teams and competitions', 'People', 'TV programmes']);
		expect(card('c0-News')).not.toBeNull();
		await press('DOWN DOWN DOWN DOWN');
		expect(focused().dataset.card).toBe('c0-News');
		expect(rowTitles()).toEqual(['Movies, shows and anime', 'Teams and competitions', 'People', 'TV programmes']);
	});

	test('it says what is missing, and an error is tried again', async () => {
		brave();
		const first = later();
		mockSession.loadActors.mockReturnValueOnce(first.promise);
		await begin({settings: {fastFollow: []}});
		expect(mockSession.loadActors).not.toHaveBeenCalled();
		await press('0 9');
		expect(emptyText()).toBe('Searching. Not everything is loaded yet.');
		await press('1 2 7');
		expect($('[data-note]').textContent).toBe('Not everything is loaded yet');
		first.reject(new Error('no'));
		await settle(0);
		expect($('[data-note]').textContent).toBe('Jellyfin did not answer. Trying again.');
		await press('9');
		expect(emptyText()).toBe('Jellyfin did not answer. Trying again.');
		await settle(60000);
		expect(emptyText()).toBe('Nothing found. Press 1 to delete the last letter.');
	});

	test('a running programme opens the player, and the same card has the focus after it', async () => {
		await begin();
		await press('0 6 3 9 7 2 DOWN');
		expect(focused().textContent).toBe('News c0On now  ·  Channel 0');
		expect(hint()).toMatch(/OK\s*Watch/);
		await press('OK');
		await settle(50);
		expect(launches()).toEqual([{type: 'channel', channel: channels[0], lineup: channels.filter((channel) => channel.Id !== 'c39')}]);
		await leaveApp();
		expect(focused().dataset.card).toBe('c0-News');
	});

	test('a person page says that its titles are not loaded, also after an error', async () => {
		const titles = later();
		mockSession.loadPerson.mockReturnValue(titles.promise);
		await begin();
		await press('0');
		await settle(2000);
		await press('2 5 2 7 DOWN OK');
		expect(pageName()).toBe('person');
		expect(emptyText()).toBe('The titles are not loaded yet');
		titles.reject(new Error('no'));
		await settle(20);
		expect(message()).toBe('The titles did not load');
		expect(emptyText()).toBe('The titles are not loaded yet');
	});

	test('a title page opened from it belongs to Search, and RETURN asks before it closes', async () => {
		brave();
		await begin();
		await press('0 2 7 DOWN OK CHDN');
		expect(pageName()).toBe('title');
		expect($('[data-page][data-active="true"]').dataset.page).toBe('Search');
		expect(hint()).not.toMatch(/CH/);
		await press('RETURN');
		expect(focused().dataset.card).toBe('m1');
		await press('RETURN');
		expect(message()).toBe('Press RETURN again to close Moonfin');
	});
});

describe('Settings', () => {
	const line = (key) => $(`[data-setting="${key}"]`);
	const follow = (key) => $(`[data-follow="${key}"]`);
	const follows = () => $$('[data-follow]').map((entry) => entry.dataset.follow);
	const RED_TEAM = {v: 'Red Town', sp: 'Football', lg: 'Premier League', k: 'team', p: 3};
	const SNOOKER = {v: 'Snooker', sp: 'Snooker', k: 'sport', p: 2};
	const guideOf = (...shown) => ({channels, programs: shown.reduce((all, [Name, from, extra], i) => ({...all, [`c${i}`]: [sportOf(i, {
		Name, StartDate: new Date(NOW + from * MIN).toISOString(), EndDate: new Date(NOW + (from + 90) * MIN).toISOString(), ...extra
	})]}), {})});
	const guide = guideOf(['Live PL: Red Town - Blue Town', -10], ['Live Handball: Home - Away', 60], ['Snooker: Cup', -20, {ChannelName: 'Eurosport 1'}]);
	let stored;
	const beginWith = async (settings, programme = guide) => {
		stored = settings;
		mockSession.loadGuide.mockResolvedValue(programme);
		mockSession.saveSettings.mockImplementation(async (changes) => {
			stored = {...stored, ...changes};
			return stored;
		});
		await begin({settings});
	};

	test('the lines have their order and show what is stored', async () => {
		await beginWith({
			fastFollow: [RED_TEAM, SNOOKER], fastNotice: false, fastCollections: 'each', subtitleMode: 'always', subtitleLanguage: 'deu',
			preferDefaultAudioTrack: true, seekStep: 30
		});
		await press('0 0');
		expect($$('[data-setting]').map((entry) => entry.dataset.setting)).toEqual([
			'sports', 'fastNotice', 'fastCollections', 'subtitles', 'audio', 'seekStep', 'all'
		]);
		[['sports', '2 followed'], ['fastNotice', 'Off'], ['fastCollections', 'Each title'], ['subtitles', 'German'], ['audio', 'Original'],
			['seekStep', '30 seconds']].forEach(([key, value]) => expect(line(key).textContent).toContain(value));
		expect(focused()).toBe(line('sports'));
		expect(openApp).not.toHaveBeenCalled();
	});

	test('CH changes between All settings and My sports', async () => {
		await beginWith({fastFollow: [RED_TEAM]});
		await press('0 0');
		expect($$('[data-view]').map((entry) => entry.dataset.view)).toEqual(['All settings', 'My sports']);
		for (const [name, page, view] of [['CHDN', 'sports', 'My sports'], ['CHDN', 'settings', 'All settings'], ['CHUP', 'sports', 'My sports']]) {
			await press(name);
			expect(pageName()).toBe(page);
			expect($('[data-view][data-active="true"]').dataset.view).toBe(view);
		}
	});

	test.each([
		['fastNotice', 1, 'false', {fastNotice: false}, 'Notice for “Must see”: Off'],
		['fastCollections', 2, 'each', {fastCollections: 'each'}, 'Collections: Each title'],
		['subtitles', 3, 'eng', {subtitleMode: 'always', subtitleLanguage: 'eng'}, 'Subtitles: English'],
		['subtitles', 3, 'none', {subtitleMode: 'none'}, 'Subtitles: Off'],
		['audio', 4, 'deu', {preferDefaultAudioTrack: false, audioLanguage: 'deu'}, 'Audio: German'],
		['audio', 4, 'original', {preferDefaultAudioTrack: true}, 'Audio: Original'],
		['seekStep', 5, '20', {seekStep: 20}, 'Skip with ◀ ▶: 20 seconds']
	])('OK on an option of %s (line %i, %s) saves only its keys and comes back to the line', async (key, steps, option, changes, text) => {
		await beginWith({unknown: 7, subtitleMode: 'default'});
		await press(`0 0${' DOWN'.repeat(steps)} OK`);
		expect(pageName()).toBe('option');
		await press('UP UP UP UP');
		while (focused().dataset.option !== option) await press('DOWN');
		await press('OK');
		expect(mockSession.saveSettings.mock.calls).toEqual([[changes]]);
		expect(stored).toEqual({unknown: 7, subtitleMode: 'default', ...changes});
		expect(pageName()).toBe('settings');
		expect(focused()).toBe(line(key));
		expect(focused().textContent).toContain(text.split(': ')[1]);
		expect(message()).toBe(text);
	});

	test('a value without an option is called Other, and to look at it saves nothing', async () => {
		await beginWith({subtitleMode: 'always', subtitleLanguage: 'fra', preferDefaultAudioTrack: false, audioLanguage: '', seekStep: 15});
		await press('0 0');
		['subtitles', 'audio', 'seekStep'].forEach((key) => expect(line(key).textContent).toContain('Other'));
		await press('DOWN DOWN DOWN DOWN DOWN OK');
		expect($$('[data-option]').map((entry) => entry.dataset.option)).toEqual(['5', '10', '20', '30']);
		expect($('[data-checked="true"]')).toBeNull();
		await press('RETURN');
		expect(focused()).toBe(line('seekStep'));
		expect(mockSession.saveSettings).not.toHaveBeenCalled();
	});

	test('a save that fails brings the old value back and says so', async () => {
		await beginWith({seekStep: 30});
		mockSession.saveSettings.mockRejectedValue(new Error('no'));
		await press('0 0 DOWN DOWN DOWN DOWN DOWN OK UP OK');
		expect(line('seekStep').textContent).toContain('30 seconds');
		expect(message()).toBe('This setting could not be saved');
	});

	test('a save that fails goes back also when a later one works', async () => {
		await beginWith({seekStep: 30, fastNotice: true});
		let fail, finish;
		mockSession.saveSettings.mockReturnValueOnce(new Promise((resolve, reject) => { fail = reject; }))
			.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
		await press('0 0 DOWN OK DOWN OK DOWN OK DOWN OK');
		fail(new Error('no'));
		await settle(20);
		expect(line('fastCollections').textContent).toContain('Each title');
		finish({seekStep: 30, fastNotice: true, fastCollections: 'each'});
		await settle(20);
		expect(line('fastNotice').textContent).toContain('On');
		expect(line('fastCollections').textContent).toContain('Each title');
	});

	test('the full app opens only after a save, and shows its changes when it closes', async () => {
		await beginWith({seekStep: 30});
		let finish;
		mockSession.saveSettings.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
		await press('0 0 DOWN DOWN DOWN DOWN DOWN OK UP OK DOWN OK');
		await settle(500);
		expect(openApp).not.toHaveBeenCalled();
		finish({seekStep: 20});
		await settle(50);
		expect(launches()).toEqual([{type: 'settings'}]);
		mockSession.restoreSession.mockResolvedValue({status: 'ok', user: {Id: 'u1'}, settings: {seekStep: 5}});
		await leaveApp();
		expect(focused()).toBe(line('all'));
		expect(line('seekStep').textContent).toContain('5 seconds');
	});

	test('My sports shows each entry under its level with what the guide has for it', async () => {
		await beginWith({fastFollow: [
			{v: 'Handball', sp: 'Handball', k: 'sport', p: 1}, {v: 'NHL', sp: 'Ice hockey', lg: 'NHL', k: 'league', p: 2}, SNOOKER, RED_TEAM
		]});
		await press('0 0 OK');
		expect(focused().textContent).toContain('Follow something new');
		expect(follows()).toEqual(['team:Red Town', 'league:NHL', 'sport:Snooker', 'sport:Handball']);
		expect(follow('team:Red Town').textContent).toContain('Live now: Red Town – Blue Town');
		expect(follow('sport:Snooker').textContent).toContain('On TV: Snooker Cup');
		expect(follow('sport:Handball').textContent).toContain('Next: 21:34, Home – Away');
		expect(follow('league:NHL').textContent).toContain('Nothing in the guide for the next days');
	});

	test('the three levels keep their headings and their order on the page when an entry moves', async () => {
		await beginWith({fastFollow: [RED_TEAM, SNOOKER, {v: 'Handball', sp: 'Handball', k: 'sport', p: 1}]});
		const list = () => $('.fast-list').textContent;
		await press('0 0 OK DOWN DOWN');
		expect(focused()).toBe(follow('sport:Snooker'));
		expect(list()).toMatch(/^\+Follow something new.*Must seeRed Town.*InterestedSnooker.*If nothing else is onHandball/);
		await press('UP OK DOWN OK');
		expect(list()).toMatch(/^\+Follow something new.*InterestedSnooker.*Red Town.*If nothing else is onHandball/);
		expect(list()).not.toContain('Must see');
		expect(follows()).toEqual(['sport:Snooker', 'team:Red Town', 'sport:Handball']);
	});

	test('a sport, a competition and a team can be followed, changed and removed, and Now follows at once', async () => {
		await beginWith({fastFollow: []}, guideOf(['Live PL: Red Town - Blue Town', -10], ['Live Handball: Home - Away', -5], ['Live Snooker: Cup', 60]));
		await press('0 0 OK OK');
		expect(pageName()).toBe('follow');
		expect(follows()).toEqual(['sport:Football', 'sport:Handball', 'sport:Snooker']);
		await press('DOWN OK OK');
		expect(pageName()).toBe('level');
		expect($$('[data-level]').map((entry) => entry.dataset.level)).toEqual(['3', '2', '1']);
		await press('DOWN OK');
		expect(message()).toBe('Handball: Interested');
		expect(focused()).toBe(follow('sport:Handball'));
		await press('UP OK OK DOWN OK DOWN OK DOWN DOWN OK');
		expect(stored.fastFollow).toEqual([
			{v: 'Handball', sp: 'Handball', k: 'sport', p: 2}, {v: 'Blue Town', sp: 'Football', lg: 'Premier League', k: 'team', p: 1}
		]);
		await press('RED');
		expect($('[data-event]').dataset.event).toBe('e1');
		await press('0 0 OK DOWN OK DOWN DOWN DOWN OK');
		expect(message()).toBe('Handball removed');
		expect(follows()).toEqual(['team:Blue Town']);
		expect(stored.fastFollow).toEqual([{v: 'Blue Town', sp: 'Football', lg: 'Premier League', k: 'team', p: 1}]);
		await press('RED');
		expect($('[data-event]').dataset.event).toBe('e0');
	});

	test('an empty follow list stays empty', async () => {
		await beginWith({fastFollow: []});
		expect(emptyText()).toBe('Nothing you follow is in the guide');
		expect(focused().textContent).toContain('Choose your sports');
		await press('0 0 OK');
		expect(follows()).toEqual([]);
		expect(focused().textContent).toContain('Follow something new');
	});

	test('without a guide the pages of the follow list open empty', async () => {
		await beginWith({fastFollow: []}, {channels: [], programs: {}});
		await press('0 0 OK OK');
		expect(pageName()).toBe('follow');
		expect(emptyText()).toBe('Nothing in the guide yet');
		await press('OK DOWN RETURN');
		expect(pageName()).toBe('sports');
	});

	test('Choose your sports comes after the last event and opens My sports', async () => {
		await beginWith({fastFollow: [RED_TEAM]});
		await press('RIGHT DOWN DOWN');
		expect(focused().textContent).toContain('Choose your sports');
		await press('OK');
		expect(pageName()).toBe('sports');
		await press('RETURN');
		expect(pageName()).toBe('settings');
	});

	test('Search finds a team, and its level page comes back to the same text', async () => {
		await beginWith({fastFollow: []});
		await press('0 7 3 3 DOWN');
		expect(focused().textContent).toContain('Red TownFollow this team');
		await press('OK RETURN');
		expect($('[data-typed]').textContent).toMatch(/^7.*3.*3/);
		await press('OK OK');
		expect(pageName()).toBe('search');
		expect(focused().textContent).toContain('Red TownFollowing: Must see');
		expect(stored.fastFollow).toEqual([RED_TEAM]);
	});

	const starting = guideOf(['Live PL: Red Town - Blue Town', 1], ['Live PL: Red Town - Blue Town', 1], ['Live Handball: Home - Away', -5]);
	test('a must-see event that starts is said once for ten seconds and leaves the page alone', async () => {
		await beginWith({fastFollow: [RED_TEAM]}, starting);
		await press('YELLOW RIGHT');
		const before = focused();
		await settle(60000);
		expect($$('[data-notice]').map((entry) => entry.textContent)).toEqual(['Red Town has startedNow']);
		expect(focused()).toBe(before);
		await press('LEFT');
		expect(pageName()).toBe('movies');
		expect($('[data-notice]')).not.toBeNull();
		await settle(10000);
		expect($('[data-notice]')).toBeNull();
		await settle(120000);
		expect($('[data-notice]')).toBeNull();
	});

	test('RED goes from the notice to the event', async () => {
		await beginWith({fastFollow: [RED_TEAM]}, starting);
		await press('CHDN');
		await settle(60000);
		await press('RED');
		expect($('[data-notice]')).toBeNull();
		expect(focused().textContent).toContain('Red Town');
	});

	test.each([
		['the notice is off', {fastFollow: [RED_TEAM], fastNotice: false}, 1],
		['the event is not a must-see', {fastFollow: [{...RED_TEAM, p: 2}]}, 1],
		['the event ran before the start', {fastFollow: [RED_TEAM]}, -1]
	])('there is no notice when %s', async (name, settings, from) => {
		await beginWith(settings, guideOf(['Live PL: Red Town - Blue Town', from]));
		await settle(60000);
		expect($('[data-notice]')).toBeNull();
	});
});

describe('the settings of the fast pages in the full app', () => {
	const PUSH = ['push', 'tv', {subtitleMode: 'always', defaultSubtitleLanguage: 'deu'}];
	const ALL = ['subtitleMode', 'subtitleLanguage', 'seekStep'];
	// The full app asks at once, before the stored settings are read.
	let context;
	const mount = async (sync, ms = 5000) => {
		mockProfile.calls = [];
		mockProfile.pull = null;
		mockProfile.values = {subtitleMode: 'flagged', defaultSubtitleLanguage: 'eng', themeMusicEnabled: true};
		delete mockStorage.pluginSyncInitialized;
		mockStorage.settings = JSON.stringify({seekStep: 20, subtitleMode: 'always', subtitleLanguage: 'deu', fastUnsynced: ALL});
		const Probe = () => {
			context = useSettings();
			useEffect(() => {
				context[sync]('http://server', 'token');
			}, []); // eslint-disable-line react-hooks/exhaustive-deps
			return null;
		};
		const view = render(<SettingsProvider><Probe /></SettingsProvider>);
		await settle(0);
		await settle(ms);
		return view;
	};
	const stored = () => JSON.parse(mockStorage.settings);
	const CHOSEN = {seekStep: 20, subtitleMode: 'always', subtitleLanguage: 'deu', themeMusicEnabled: true};

	test('stay when another part of the app pulls the profile first', async () => {
		await mount('syncFromServer');
		expect(mockProfile.calls).toEqual([['pull']]);
		expect(stored()).toMatchObject({...CHOSEN, fastUnsynced: ALL});
	});

	test('go to the server before the login pulls its profile, which does not change them', async () => {
		mockProfile.answer = () => true;
		await mount('syncOnLogin');
		expect(mockProfile.calls.slice(0, 2)).toEqual([PUSH, ['pull']]);
		expect(stored()).toMatchObject({...CHOSEN, fastUnsynced: []});
	});

	test('stay and are sent again at the next login when the server refuses them', async () => {
		mockProfile.answer = () => Promise.reject(new Error('no'));
		await mount('syncOnLogin');
		expect(stored()).toMatchObject({...CHOSEN, fastUnsynced: ['subtitleMode', 'subtitleLanguage']});
	});

	test('are done when the server takes them at the second try', async () => {
		mockProfile.answer = jest.fn(() => Promise.resolve(true)).mockRejectedValueOnce(new Error('busy'));
		await mount('syncOnLogin');
		expect(stored()).toMatchObject({...CHOSEN, fastUnsynced: []});
	});

	test('a newer choice in the full app is the one that the server gets', async () => {
		mockProfile.answer = () => new Promise((resolve) => { setTimeout(resolve, 1000); });
		await mount('syncOnLogin', 300);
		act(() => context.updateSetting('subtitleMode', 'none'));
		await settle(10000);
		const pushes = mockProfile.calls.filter(([name]) => name === 'push');
		expect(pushes[pushes.length - 1][2]).toMatchObject({subtitleMode: 'none'});
		expect(stored()).toMatchObject({subtitleMode: 'none', fastUnsynced: []});
	});

	test('a full app that is closed writes nothing more when its pull ends', async () => {
		mockProfile.answer = () => true;
		const waitForPull = new Promise((resolve) => { setTimeout(resolve, 3000); });
		const mounting = mount('syncFromServer', 0);
		mockProfile.pull = () => waitForPull;
		const view = await mounting;
		view.unmount();
		mockStorage.settings = JSON.stringify({seekStep: 30});
		await settle(5000);
		expect(stored()).toEqual({seekStep: 30});
	});

	test('a push of the closed full app says nothing about a newer choice', async () => {
		mockProfile.answer = () => new Promise((resolve) => { setTimeout(resolve, 1500); });
		const view = await mount('syncOnLogin', 300);
		view.unmount();
		const newer = {subtitleMode: 'none', fastUnsynced: ['subtitleMode']};
		mockStorage.settings = JSON.stringify(newer);
		render(<SettingsProvider><i /></SettingsProvider>);
		await settle(5000);
		expect(stored()).toMatchObject(newer);
	});

	test('settings that cannot be read do not stop the login', async () => {
		mockProfile.answer = () => true;
		const read = JSON.parse;
		jest.spyOn(JSON, 'parse').mockImplementationOnce(() => { throw new Error('no'); }).mockImplementation(read);
		await mount('syncOnLogin');
		expect(mockProfile.calls).toEqual([['pull']]);
		expect(context.loaded).toBe(true);
	});
});

describe('the start screen', () => {
	const starts = () => Array.from(document.querySelectorAll('[data-loading]'));
	const film = () => Array.from(root.querySelectorAll('[data-loading="title"]'));

	test('OK on a channel puts its screen up before the app is there, and the player takes it down', async () => {
		let answer;
		openApp.mockImplementation(() => new Promise((resolve) => {
			answer = resolve;
		}));
		await beginSport();
		await press('OK');
		const {launch, overPlayer} = openApp.mock.calls[0][0];
		expect(starts()).toEqual([launch.screen.querySelector('[data-loading="live"]')]);
		expect(launch.screen.textContent).toContain('Home 0 – Away 0');
		expect($('[data-message]').textContent).toBe('');
		const stop = overPlayer.attach({state: () => ({item: launch.channel, isLiveTV: true})});
		expect(launch.screen).toBeNull();
		expect(film()).toEqual([]);
		stop();
		answer(unmount);
	});

	test('Play on a film shows its title, and a failed open takes it down', async () => {
		let fail;
		openApp.mockImplementation(() => new Promise((resolve, reject) => {
			fail = reject;
		}));
		await begin();
		await press('YELLOW OK OK');
		const {launch} = openApp.mock.calls[0][0];
		const {screen} = launch;
		expect(film()).toEqual([screen]);
		expect(screen.textContent).toContain('Loading');
		expect(screen.querySelector('.fast-over-title').textContent).toBe(launch.item.Name);
		expect(screen.querySelector('img').getAttribute('src')).toContain('/Images/Backdrop?maxWidth=1280&quality=70');
		await act(async () => fail(new Error('no')));
		expect(screen.isConnected).toBe(false);
		expect(launch.screen).toBeNull();
	});
});
