const mockStore = {settings: null, save: null};
const mockAccounts = {active: null, all: []};
const mockApi = {
	getUserConfiguration: jest.fn(), getLiveTvChannels: jest.fn(), getLiveTvPrograms: jest.fn(), getItems: jest.fn(),
	getItemForDetail: jest.fn(), getSimilar: jest.fn(), getLibraries: jest.fn(), getResumeItems: jest.fn(), getNextUp: jest.fn(), getEpisodes: jest.fn()
};
const mockSet = {server: jest.fn(), type: jest.fn(), auth: jest.fn()};
const mockPins = {server: null};
const mockRatings = {list: []};

jest.mock('../services/storage', () => ({
	initStorage: () => Promise.resolve(), getFromStorage: (key) => Promise.resolve(key === 'settings' ? mockStore.settings : null),
	saveToStorage: (key, value) => mockStore.save(key, value)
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

const {loadActors, loadBoxes, loadDetails, loadGuide, loadMovies, loadPerson, loadShow, loadShows, restoreSession, saveSettings} = require('./session');

const account = (userId, extra) => ({
	serverId: 's1', url: 'http://server', userId, accessToken: `token-${userId}`, serverType: 'jellyfin', ...extra
});
const user = (Policy = {}) => ({Id: 'u1', Policy});

beforeEach(() => {
	jest.spyOn(console, 'warn').mockImplementation(() => {});
	mockStore.settings = {};
	mockStore.save = jest.fn(async (key, value) => {
		mockStore.settings = value;
		return true;
	});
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
		expect(mockApi.getItems.mock.calls[1][0]).toMatchObject({PersonIds: 'p1', IncludeItemTypes: 'Movie,Series'});
	});

	const library = (Name, CollectionType = 'tvshows') => ({Id: `lib-${Name}`, Name, CollectionType});
	const episode = (Id, SeriesId, ParentIndexNumber, IndexNumber, extra) => ({Id, SeriesId, ParentIndexNumber, IndexNumber, Type: 'Episode', ...extra});
	const idsOf = (items) => items && items.map((item) => item.id);

	test('the show libraries are found by their type, and anime by the name', async () => {
		mockApi.getItems.mockImplementation(({ParentId}) => Promise.resolve({Items: [{Id: `in-${ParentId}`, Type: 'Series', UserData: {UnplayedItemCount: 2}}]}));
		mockApi.getLibraries.mockResolvedValue({Items: [library('Series'), library('Kids'), library('My ANIME'), library('Films', 'movies')]});
		mockApi.getResumeItems.mockResolvedValue({Items: [{Id: 'm1', Type: 'Movie'}, episode('e2', 's1', 1, 2)]});
		mockApi.getNextUp.mockResolvedValue({Items: [episode('e5', 's2', 3, 5)]});
		const {shows, anime, next} = await loadShows();
		expect(idsOf(shows)).toEqual(['in-lib-Series', 'in-lib-Kids']);
		expect(shows[0]).toMatchObject({series: true, unplayed: 2});
		expect(idsOf(anime)).toEqual(['in-lib-My ANIME']);
		expect(next).toMatchObject([{id: 'e2', showId: 's1', season: 1, number: 2}, {id: 'e5', showId: 's2', season: 3, number: 5}]);
		expect(mockApi.getItems.mock.calls.map(([query]) => [query.IncludeItemTypes, query.ParentId])).toEqual([
			['Series', 'lib-Series'], ['Series', 'lib-Kids'], ['Series', 'lib-My ANIME']
		]);
	});

	test.each([[[library('Series')], ['in-lib-Series']], [[library('Anime')], ['in-lib-Anime']], [[], []]])(
		'without a second kind of library there is no anime, and a failed Next Up leaves the shows: %j', async (libraries, shows) => {
			mockApi.getItems.mockImplementation(({ParentId}) => Promise.resolve({Items: [{Id: `in-${ParentId}`}]}));
			mockApi.getLibraries.mockResolvedValue({Items: libraries});
			mockApi.getResumeItems.mockResolvedValue({Items: [episode('e2', 's1', 1, 2)]});
			mockApi.getNextUp.mockRejectedValue(new Error('slow'));
			const answer = await loadShows();
			expect(idsOf(answer.shows)).toEqual(shows);
			expect(answer).toMatchObject({anime: null, next: []});
		});

	test('slow next episodes come after the shows', async () => {
		let answerNext;
		mockApi.getItems.mockResolvedValue({Items: [{Id: 's1', Type: 'Series'}]});
		mockApi.getLibraries.mockResolvedValue({Items: [library('Series')]});
		mockApi.getResumeItems.mockResolvedValue({Items: []});
		mockApi.getNextUp.mockReturnValue(new Promise((resolve) => {
			answerNext = resolve;
		}));
		const onLate = jest.fn();
		const answer = await loadShows(onLate);
		expect(idsOf(answer.shows)).toEqual(['s1']);
		expect('next' in answer).toBe(false);
		expect(onLate).not.toHaveBeenCalled();
		answerNext({Items: [episode('e5', 's1', 3, 5)]});
		await new Promise((resolve) => setTimeout(resolve));
		expect(onLate.mock.calls).toMatchObject([[{next: [{id: 'e5', showId: 's1'}]}]]);
	});

	test('a show has its episodes with a file in order, the specials last', async () => {
		mockApi.getItemForDetail.mockResolvedValue({Id: 's1', People: []});
		mockApi.getEpisodes.mockResolvedValue({Items: [
			episode('sp', 's1', 0, 1), episode('b2', 's1', 2, 2, {LocationType: 'Virtual'}), episode('b1', 's1', 2, 1), episode('a2', 's1', 1, 2),
			episode('a1', 's1', 1, 1, {UserData: {Played: true}})
		]});
		mockApi.getNextUp.mockResolvedValue({Items: [{Id: 'b1'}]});
		const {episodes, play, cast} = await loadShow('s1');
		expect(idsOf(episodes)).toEqual(['a1', 'a2', 'b1', 'sp']);
		expect(play.id).toBe('b1');
		expect(cast).toEqual([]);
		mockApi.getNextUp.mockRejectedValue(new Error('no'));
		expect((await loadShow('s1')).play.id).toBe('a2');
	});

	test('the actors come in pieces of 50 titles with a pause before each', async () => {
		const titles = Array.from({length: 53}, (_, i) => ({Id: `t${i}`, People: i % 50 ? [] : [
			{Id: 'p1', Name: 'Al', Type: 'Actor', PrimaryImageTag: 'x'}, {Id: 'p1', Name: 'Al', Type: 'Actor', PrimaryImageTag: 'x'},
			{Id: 'p2', Name: 'Eve', Type: 'Director'}
		]}));
		const steps = [];
		mockApi.getItems.mockImplementation(({StartIndex, Limit}) => {
			steps.push(StartIndex);
			return Promise.resolve({Items: titles.slice(StartIndex, StartIndex + Limit)});
		});
		const pause = () => {
			steps.push('pause');
			return Promise.resolve();
		};
		expect(await loadActors(pause)).toEqual([{id: 'p1', name: 'Al', tag: 'x', count: 2}]);
		expect(steps).toEqual(['pause', 0, 'pause', 50]);
		expect(mockApi.getItems.mock.calls[0][0]).toMatchObject({IncludeItemTypes: 'Movie,Series', Fields: 'People', Limit: 50});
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

describe('saveSettings', () => {
	test('saves one after the other over the newest settings and marks what changed', async () => {
		mockStore.settings = {unknown: 7, seekStep: 10};
		const [, last] = await Promise.all([saveSettings({seekStep: 20}), saveSettings({fastNotice: false}), saveSettings({seekStep: 5})]);
		expect(last).toEqual({unknown: 7, seekStep: 20, fastNotice: false, fastUnsynced: ['seekStep', 'fastNotice']});
		expect(mockStore.settings).toEqual({unknown: 7, seekStep: 5, fastNotice: false, fastUnsynced: ['seekStep', 'fastNotice']});
	});

	test('a failed read writes nothing, a failed write is an error, and the next save works', async () => {
		mockStore.settings = {seekStep: 10};
		await restoreSession();
		for (const broken of [null, '{"seekStep":']) {
			mockStore.settings = broken;
			await restoreSession({retry: true});
			await expect(saveSettings({seekStep: 20})).rejects.toThrow();
		}
		expect(mockStore.save).not.toHaveBeenCalled();
		mockStore.settings = {seekStep: 10};
		mockStore.save.mockResolvedValueOnce(false);
		await expect(saveSettings({seekStep: 20})).rejects.toThrow();
		expect(await saveSettings({seekStep: 30})).toMatchObject({seekStep: 30});
	});
});
