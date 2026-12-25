import {act} from '@testing-library/react';

const mockSession = {
	restoreSession: jest.fn(), loadGuide: jest.fn(), loadMovies: jest.fn(), loadBoxes: jest.fn(), loadDetails: jest.fn(), loadPerson: jest.fn()
};
const mockApi = {setWatched: jest.fn(), setFavorite: jest.fn()};
const mockSocket = {open: false, listeners: new Set()};
const mockRemote = {ref: null, bound: false};
const mockExitApp = jest.fn();
const mockSmartHub = {
	tile: null,
	read: () => mockSmartHub.tile && window.dispatchEvent(new window.CustomEvent('moonfin:deepLink', {detail: mockSmartHub.tile}))
};

jest.mock('./session', () => mockSession);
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
const {parseMovie, parseProgram} = require('./logic');
const {paceArrowKeys} = require('../utils/keys');

const CODES = {OK: 13, LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, RETURN: 10009, EXIT: 10182, GUIDE: 458, BLUE: 406};
const MIN = 60000;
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
const launches = () => openApp.mock.calls.map(([options]) => options?.launch);
const leaveApp = async () => {
	openApp.mock.calls[openApp.mock.calls.length - 1][0].onExit();
	await settle(20);
};

const begin = async (session = {}) => {
	mockSession.restoreSession.mockResolvedValue({status: 'ok', user: {Id: 'u1'}, settings: {}, ...session});
	start({root, openApp});
	await settle(50);
};
const toMovies = () => press('LEFT LEFT DOWN OK');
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
		expect($('[data-fast-page="live"]')).not.toBeNull();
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

	test('a guide without channels says so, keeps the menu in reach and is asked for again', async () => {
		mockSession.loadGuide.mockResolvedValue({channels: [], programs: {}});
		await begin();
		expect($('[data-fast-page]').textContent).toContain('The server sent no channels');
		expect(focused().textContent).toBe('On now');
		await press('LEFT');
		expect(focused().dataset.menuItem).toBe('Live TV');
		await press('RIGHT');
		mockSession.loadGuide.mockResolvedValue({channels, programs});
		await settle(31000);
		await press('RIGHT');
		expect(focused().textContent).toBe('News c0');
	});

	test('the focus stays when the half hour turns on a channel without a guide', async () => {
		await begin();
		await press('LEFT DOWN OK UP RIGHT DOWN');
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
		expect($('[data-fast-page="live"]')).not.toBeNull();
		await settle(50);
		expect(openApp).toHaveBeenCalledTimes(1);
	});

	test('a tile chosen during playback closes the player and opens its title', async () => {
		await begin();
		await press('OK');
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

describe('Live TV', () => {
	test('it is the first page, with a hint, and the menu opens left of the bouquets', async () => {
		await begin();
		expect($('[data-fast-page="live"]')).not.toBeNull();
		expect(focused().textContent).toBe('News c0');
		expect($('[data-hint]').textContent).toMatch(/OK\s*Watch/);
		await press('LEFT LEFT');
		expect($$('[data-menu-item]').map((entry) => entry.dataset.menuItem)).toEqual(['Now', 'Live TV', 'Movies', 'TV Shows', 'Anime', 'Search', 'Settings']);
		expect(focused().dataset.menuItem).toBe('Live TV');
	});

	test('the head tells about the selected programme and about a gap', async () => {
		await begin();
		expect($('[data-fast-page]').textContent).toMatch(/News c0On now.*20:00 to 21:34.*Channel 0.*60 min left/);
		await press('RIGHT RIGHT');
		expect($('[data-fast-page]').textContent).toContain('No programme');
	});

	test('a bouquet shows a channel without a guide last and dimmed', async () => {
		await begin();
		await press('LEFT DOWN');
		await press('RIGHT');
		for (let i = 0; i < 39; i++) await press('DOWN');
		const rows = $$('[data-channel-row]').sort((a, b) => parseInt(a.style.top, 10) - parseInt(b.style.top, 10));
		expect(rows[rows.length - 1].dataset.channelRow).toBe('c39');
		expect(rows[rows.length - 1].className).toMatch(/fast-off/);
		expect(rows[0].className).not.toMatch(/fast-off/);
	});

	test('OK opens the channel once with the bouquet, and a later programme only gives its start', async () => {
		await begin();
		await press('RIGHT OK');
		expect(openApp).not.toHaveBeenCalled();
		expect($('[data-message]').textContent).toBe('Starts today at 21:34');
		expect($('[data-hint]').textContent).not.toMatch(/remind/i);
		await press('LEFT DOWN');
		down('OK');
		down('OK', {repeat: true});
		await settle(50);
		down('OK', {repeat: true});
		await settle(50);
		expect(launches()).toEqual([{type: 'channel', channel: channels[1], lineup: channels.filter((channel) => channel.Id !== 'c39')}]);
	});
});

describe('the menu', () => {
	test('only OK opens a page of the full app', async () => {
		await begin();
		await press('LEFT LEFT DOWN');
		expect($('[data-fast-page="movies"]')).not.toBeNull();
		await press('DOWN DOWN DOWN DOWN DOWN');
		expect(openApp).not.toHaveBeenCalled();
		for (const step of ['OK', 'DOWN DOWN DOWN OK', 'DOWN OK', 'DOWN OK', 'DOWN OK']) {
			await press(step);
			await settle(50);
			await leaveApp();
		}
		expect(launches()).toEqual([
			{type: 'now'}, {type: 'library', name: 'TV Shows'}, {type: 'library', name: 'Anime'}, {type: 'search'}, {type: 'settings'}
		]);
	});
});

describe('speed', () => {
	test('few rows are in the page after any key', async () => {
		await begin();
		for (let i = 0; i < 20; i++) {
			await press('DOWN');
			expect($$('[data-channel-row]').length).toBeLessThanOrEqual(15);
		}
		await press('LEFT LEFT DOWN OK DOWN OK');
		expect($('[data-fast-page="all"]')).not.toBeNull();
		for (let i = 0; i < 20; i++) {
			await press('DOWN');
			expect($$('[data-row]').length).toBeLessThanOrEqual(5);
		}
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

	test('BLUE shows and hides the times', async () => {
		await begin();
		expect($('[data-speed]')).toBeNull();
		await press('DOWN BLUE');
		await settle(50);
		expect($('[data-speed]').textContent).toMatch(/start\s+\d+ ms\nkey\s+median \d+\s+p95 \d+\s+worst \d+\s+count \d+\npage .*\napp /);
		await press('BLUE');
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
		await press('OK');
		await settle(50);
		expect(root.style.display).toBe('');
		expect($('[data-message]').textContent).toBe('That did not open. Try again.');
		await press('DOWN');
		expect(focused().textContent).toBe('News c1');
	});

	test('an account that gets a PIN meanwhile stays in the full app', async () => {
		await begin();
		await press('OK');
		await settle(50);
		mockSession.restoreSession.mockResolvedValue({status: 'app'});
		await leaveApp();
		expect(openApp).toHaveBeenCalledTimes(2);
		expect(openApp.mock.calls[1][0]?.onExit).toBeUndefined();
		expect(root.style.display).toBe('none');
	});

	test('without an answer after the player the pages stay, and a later refusal ends them', async () => {
		await begin();
		await press('OK');
		await settle(50);
		mockSession.restoreSession.mockResolvedValue({status: 'offline', user: {Id: 'u1'}, settings: {}});
		await leaveApp();
		expect(openApp).toHaveBeenCalledTimes(1);
		await press('DOWN');
		expect(focused().textContent).toBe('News c1');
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

	test('with the TV hub on RETURN never closes', async () => {
		await begin({settings: {hubEnabled: true, exitConfirmation: false}});
		await press('RETURN RETURN');
		expect(mockExitApp).not.toHaveBeenCalled();
	});

	test.each(['EXIT', 'GUIDE'])('%s goes to Live TV', async (name) => {
		await begin();
		await toTitle();
		await press(name);
		expect($('[data-fast-page="live"]')).not.toBeNull();
		expect(focused().dataset.menuItem).toBeUndefined();
		expect(mockExitApp).not.toHaveBeenCalled();
	});
});
