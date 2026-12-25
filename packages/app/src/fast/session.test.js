const mockStore = {settings: null};
const mockAccounts = {active: null, all: []};
const mockApi = {
	getUserConfiguration: jest.fn(), getLiveTvChannels: jest.fn(), getLiveTvPrograms: jest.fn(), getItems: jest.fn(),
	getItemForDetail: jest.fn(), getSimilar: jest.fn()
};
const mockSet = {server: jest.fn(), type: jest.fn(), auth: jest.fn()};
const mockPins = {server: null};
const mockRatings = {list: []};

jest.mock('../services/storage', () => ({
	initStorage: () => Promise.resolve(), getFromStorage: (key) => Promise.resolve(key === 'settings' ? mockStore.settings : null)
}));
jest.mock('../services/multiServerManager', () => ({
	getActiveServer: () => Promise.resolve(mockAccounts.active), getAllServersArray: () => Promise.resolve(mockAccounts.all)
}));
jest.mock('../services/jellyfinApi', () => ({
	api: mockApi, initDeviceId: () => Promise.resolve(),
	setServer: (...args) => mockSet.server(...args), setServerType: (...args) => mockSet.type(...args), setAuth: (...args) => mockSet.auth(...args)
}));
jest.mock('../services/parentalControls', () => ({
	loadParentalControls: () => Promise.resolve(), parentalScopeKey: () => 'k', setParentalScope: () => {}, getBlockedRatings: () => mockRatings.list
}));
jest.mock('../utils/signInPin', () => ({
	signInPinFor: (settings, userId) => settings.userPins?.[userId] || {enabled: false},
	isSignInPinEnabled: (record) => Boolean(record?.enabled),
	refreshSignInPin: (record) => Promise.resolve(mockPins.server || record)
}));

const {loadBoxes, loadDetails, loadGuide, loadMovies, loadPerson, restoreSession} = require('./session');

const account = (userId, extra) => ({
	serverId: 's1', url: 'http://server', userId, accessToken: `token-${userId}`, serverType: 'jellyfin', ...extra
});
const user = (Policy = {}) => ({Id: 'u1', Policy});

beforeEach(() => {
	jest.spyOn(console, 'warn').mockImplementation(() => {});
	mockStore.settings = {};
	mockAccounts.active = account('u1');
	mockAccounts.all = [account('u1'), account('u2')];
	mockPins.server = null;
	mockRatings.list = [];
	Object.values(mockApi).forEach((mock) => mock.mockReset().mockResolvedValue({Items: []}));
	mockApi.getUserConfiguration.mockResolvedValue(user());
	Object.values(mockSet).forEach((mock) => mock.mockReset());
});

describe('restoreSession', () => {
	test('a saved account without restrictions is signed in', async () => {
		expect(await restoreSession()).toMatchObject({status: 'ok', user: {Id: 'u1'}, settings: {}});
		expect(mockSet.server).toHaveBeenCalledWith('http://server');
		expect(mockSet.type).toHaveBeenCalledWith('jellyfin');
		expect(mockSet.auth).toHaveBeenCalledWith('u1', 'token-u1');
	});

	test.each([
		['no account is saved', () => { mockAccounts.active = null; }],
		['auto-login is off', () => { mockStore.settings = {autoLoginBehavior: 'disabled'}; }],
		['every start asks for the sign-in', () => { mockStore.settings = {alwaysAuthenticate: true}; }],
		['the server refuses the user', () => mockApi.getUserConfiguration.mockRejectedValue(new Error('401'))]
	])('it asks for the sign-in when %s', async (name, prepare) => {
		prepare();
		expect((await restoreSession()).status).toBe('login');
	});

	test('auto-login can name an account of its own', async () => {
		mockStore.settings = {autoLoginBehavior: 'currentUser', autoLoginServerId: 's1', autoLoginUserId: 'u2'};
		await restoreSession();
		expect(mockSet.auth).toHaveBeenCalledWith('u2', 'token-u2');
	});

	test('after a sign-in the account that signed in counts, and only a refusal is final', async () => {
		mockStore.settings = {autoLoginBehavior: 'disabled'};
		expect((await restoreSession({retry: true})).status).toBe('ok');
		mockApi.getUserConfiguration.mockRejectedValue(new Error('gone'));
		expect(await restoreSession({retry: true})).toMatchObject({status: 'offline', user: {Id: 'u1'}});
		mockApi.getUserConfiguration.mockRejectedValue(Object.assign(new Error('refused'), {status: 401}));
		expect((await restoreSession({retry: true})).status).toBe('app');
	});

	test.each([
		['the setting is off', () => { mockStore.settings = {fastStart: false}; }],
		['the server is Plex', () => { mockAccounts.active = account('u1', {serverType: 'plex'}); }],
		['the server is Emby', () => { mockAccounts.active = account('u1', {serverType: 'emby'}); }],
		['kids mode is on', () => { mockStore.settings = {kidsModeEnabled: true}; }],
		['this TV has a PIN', () => { mockStore.settings = {userPins: {u1: {enabled: true}}}; }],
		['the server has a PIN', () => { mockPins.server = {enabled: true}; }],
		['the profile has access hours', () => mockApi.getUserConfiguration.mockResolvedValue(user({AccessSchedules: [{}]}))],
		['the profile has a rating limit', () => mockApi.getUserConfiguration.mockResolvedValue(user({MaxParentalRating: 12}))],
		['the profile has blocked tags', () => mockApi.getUserConfiguration.mockResolvedValue(user({BlockedTags: ['x']}))],
		['ratings are blocked', () => { mockRatings.list = ['R']; }],
		['ratings are blocked in the old place', () => { mockStore.settings = {blockedRatings: ['R']}; }]
	])('the full app takes over when %s', async (name, prepare) => {
		prepare();
		expect((await restoreSession()).status).toBe('app');
	});
});

describe('loading', () => {
	test('the guide asks for at most 50 channels at once, with their genres', async () => {
		const channels = Array.from({length: 62}, (_, i) => ({Id: `c${i}`, Name: `C${i}`, ChannelNumber: String(62 - i)}));
		mockApi.getLiveTvChannels.mockResolvedValue({Items: channels});
		mockApi.getLiveTvPrograms.mockImplementation((ids) => Promise.resolve({Items: [
			{Id: 'p2', ChannelId: ids[0], Name: 'Second', StartDate: '2026-12-23T20:00:00Z', EndDate: '2026-12-23T21:00:00Z'},
			{Id: 'p1', ChannelId: ids[0], Name: 'First', StartDate: '2026-12-23T19:00:00Z', EndDate: '2026-12-23T20:00:00Z'},
			{Id: 'p0', ChannelId: ids[0], Name: 'Sendepause', StartDate: '2026-12-23T18:00:00Z', EndDate: '2026-12-23T19:00:00Z'}
		]}));
		const guide = await loadGuide(0, 1000);
		expect(mockApi.getLiveTvPrograms.mock.calls.map(([ids]) => ids.length)).toEqual([50, 12]);
		expect(mockApi.getLiveTvPrograms.mock.calls[0][3].fields.split(',').sort()).toEqual(['Genres', 'Overview']);
		expect(guide.channels[0].Id).toBe('c61');
		expect(guide.programs.c61.map((program) => program.title)).toEqual(['First', 'Second']);
		expect(guide.programs.c0).toEqual([]);
	});

	test('the movie list leaves the cast and the streams out', async () => {
		mockApi.getItems.mockResolvedValue({Items: [{Id: 'm1', Name: 'Heat'}]});
		expect(await loadMovies()).toMatchObject([{id: 'm1', title: 'Heat'}]);
		expect(JSON.stringify(mockApi.getItems.mock.calls[0][0])).not.toMatch(/People|MediaStreams/);
		await loadPerson('p1');
		expect(mockApi.getItems.mock.calls[1][0]).toMatchObject({PersonIds: 'p1'});
	});

	test('a collection holds its movies in the order of release', async () => {
		mockApi.getItems.mockImplementation(({ParentId}) => Promise.resolve({
			Items: ParentId ? [{Id: 'm1'}, {Id: 'm2'}] : [{Id: 'b1', Name: 'Avatar Collection'}]
		}));
		expect(await loadBoxes()).toMatchObject([{id: 'b1', title: 'Avatar', items: ['m1', 'm2']}]);
	});

	test('the details of one title come with its cast and similar titles', async () => {
		mockApi.getItemForDetail.mockResolvedValue({Id: 'm1', People: [{Id: 'p1', Name: 'Al', Role: 'Vincent', Type: 'Actor'}, {Id: 'p2', Type: 'Director'}]});
		mockApi.getSimilar.mockRejectedValue(new Error('no'));
		expect(await loadDetails('m1')).toMatchObject({cast: [{id: 'p1', name: 'Al', role: 'Vincent'}], similar: []});
		expect(mockApi.getItemForDetail).toHaveBeenCalledWith('m1');
	});
});

test('the guide of the full app still asks for the overview only', async () => {
	const real = jest.requireActual('../services/jellyfinApi');
	const fetched = [];
	global.fetch = jest.fn((url) => {
		fetched.push(String(url));
		return Promise.resolve({ok: true, status: 200, headers: {get: () => 'application/json'}, json: () => Promise.resolve({Items: []}), text: () => Promise.resolve('{"Items":[]}')});
	});
	real.setServer('http://server');
	await real.api.getLiveTvPrograms(['c1'], new Date(0), new Date(1));
	await real.api.getLiveTvPrograms(['c1'], new Date(0), new Date(1), {fields: 'Overview,Genres'});
	const fields = fetched.filter((url) => url.includes('/LiveTv/Programs')).map((url) => decodeURIComponent(url).match(/Fields=([^&]*)/)[1]);
	expect(fields).toEqual(['Overview', 'Overview,Genres']);
});
