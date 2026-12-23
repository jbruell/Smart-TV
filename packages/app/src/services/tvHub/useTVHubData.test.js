import {act, renderHook, waitFor} from '@testing-library/react';

import {api, getUserId} from '../jellyfinApi';
import {useTVHubData, NOTICE_MS, STALE_MS} from './useTVHubData';

jest.mock('../jellyfinApi', () => ({
	api: {getLiveTvChannels: jest.fn(), getLiveTvPrograms: jest.fn(), getResumeItems: jest.fn(), getNextUp: jest.fn()},
	getUserId: jest.fn()
}));
jest.mock('../liveTvLastChannel', () => ({loadLiveTvLastChannel: async () => {}, getLiveTvLastChannelId: () => null}));
jest.mock('../parentalControls', () => ({withoutBlockedItems: (items) => items}));
jest.mock('../blockedContentGate', () => ({isBlockedNow: (item) => item.Blocked === true}));

const MIN = 60000;
const T0 = Date.parse('2026-12-19T20:00:00Z');
const at = (m) => new Date(T0 + m * MIN).toISOString();
const fav = (id, n) => ({Id: id, Name: `Ch ${id}`, ChannelNumber: String(n), UserData: {IsFavorite: true}});

let programs;
const setupApi = (user) => {
	getUserId.mockReturnValue(user);
	api.getLiveTvChannels.mockResolvedValue({Items: [fav('a', 1), fav('b', 2)]});
	api.getLiveTvPrograms.mockImplementation(async () => ({Items: programs}));
	api.getResumeItems.mockResolvedValue({Items: [{Id: `${user}-movie`, Name: `Film of ${user}`, Type: 'Movie'}, {Id: 'x', Name: 'Hidden', Blocked: true}]});
	api.getNextUp.mockResolvedValue({Items: []});
};

const base = {enabled: true, menuActive: true, settings: {hubNotices: true, hubGroup: 'favorites', hubConference: 'Konferenz'}, userId: 'u1', serverId: 's1', allowLive: true, allowYouTube: true, shell: false};
const ids = (result) => result.current.rows.map((r) => r.id);
const row = (result, id) => result.current.rows.find((entry) => entry.id === id);

beforeEach(() => {
	jest.useFakeTimers({now: T0});
	programs = [];
	setupApi('u1');
});
afterEach(() => jest.useRealTimers());

test('builds the three rows from the guide and resume items, blocked items filtered', async () => {
	programs = [{Id: 'm1', ChannelId: 'a', Name: 'Match', StartDate: at(-30), EndDate: at(60), IsSports: true}];
	const {result} = renderHook(() => useTVHubData(base));
	await waitFor(() => expect(row(result, 'live').summary).toBe('1 live'));
	await waitFor(() => expect(row(result, 'jellyfin').entries.map((e) => e.id)).toEqual(['jellyfin:u1-movie']));
	expect(ids(result)).toEqual(['live', 'jellyfin', 'youtube']);
	expect(row(result, 'live').entries[0].action).toMatchObject({type: 'channel', item: {Id: 'a'}});
});

test('disabled, gated or kids mode never fetches; shell shows no account data', () => {
	const {result, rerender} = renderHook((p) => useTVHubData(p), {initialProps: {...base, enabled: false}});
	expect(result.current.rows).toEqual([]);
	rerender({...base, shell: true, allowLive: false, allowYouTube: false});
	expect(ids(result)).toEqual(['jellyfin', 'signin']);
	expect(row(result, 'jellyfin')).toMatchObject({summary: 'Server not reachable', entries: [], action: {type: 'retry'}});
	expect(api.getLiveTvChannels).not.toHaveBeenCalled();
	expect(api.getResumeItems).not.toHaveBeenCalled();
});

test('a user switch drops the old rows and ignores a late reply for the old user', async () => {
	let releaseOld;
	api.getResumeItems.mockImplementationOnce(() => new Promise((resolve) => {
		releaseOld = () => resolve({Items: [{Id: 'old', Name: 'Old account film', Type: 'Movie'}]});
	}));
	const {result, rerender} = renderHook((p) => useTVHubData(p), {initialProps: base});
	await waitFor(() => expect(releaseOld).toBeDefined());

	setupApi('u2');
	rerender({...base, userId: 'u2'});
	await act(async () => releaseOld());
	await waitFor(() => expect(row(result, 'jellyfin').entries.map((e) => e.id)).toEqual(['jellyfin:u2-movie']));
	expect(JSON.stringify(result.current.rows)).not.toContain('Old account film');
});

test('does not fetch while the api module still belongs to another account', async () => {
	getUserId.mockReturnValue('someone-else');
	renderHook(() => useTVHubData(base));
	await act(async () => jest.advanceTimersByTime(STALE_MS));
	expect(api.getResumeItems).not.toHaveBeenCalled();
	expect(api.getLiveTvChannels).not.toHaveBeenCalled();
});

test('kickoff notice shows once for 10 s, queues the next, and never repeats', async () => {
	programs = [
		{Id: 'k1', ChannelId: 'a', Name: 'Kickoff A', StartDate: at(-1), EndDate: at(90), IsSports: true},
		{Id: 'k2', ChannelId: 'b', Name: 'Kickoff B', StartDate: at(-1), EndDate: at(90), IsSports: true},
		{Id: 'old', ChannelId: 'b', Name: 'Running', StartDate: at(-200), EndDate: at(-2), IsSports: true}
	];
	const {result} = renderHook(() => useTVHubData({...base, menuActive: false}));
	await waitFor(() => expect(result.current.notice).toMatchObject({id: 'kickoff:k1', title: 'Kickoff A', item: {Id: 'a'}}));
	expect(result.current.notice.lineup.map((c) => c.Id)).toEqual(['a', 'b']);

	act(() => result.current.dismissNotice());
	expect(result.current.notice).toMatchObject({id: 'kickoff:k2'});
	act(() => jest.advanceTimersByTime(NOTICE_MS));
	expect(result.current.notice).toBeNull();

	// A later guide check with the same events announces nothing again.
	await act(async () => jest.advanceTimersByTime(STALE_MS));
	expect(api.getLiveTvChannels.mock.calls.length).toBeGreaterThan(1);
	expect(result.current.notice).toBeNull();
});

test('notices stay off when the setting is off or Live TV is not allowed', async () => {
	programs = [{Id: 'k1', ChannelId: 'a', Name: 'Kickoff', StartDate: at(-1), EndDate: at(90), IsSports: true}];
	const {result} = renderHook(() => useTVHubData({...base, settings: {...base.settings, hubNotices: false}}));
	await waitFor(() => expect(row(result, 'live').summary).toBe('1 live'));
	expect(result.current.notice).toBeNull();
	const view = renderHook(() => useTVHubData({...base, allowLive: false}));
	await act(async () => jest.advanceTimersByTime(1000));
	expect(view.result.current.notice).toBeNull();
	expect(view.result.current.rows.map((r) => r.id)).toEqual(['jellyfin', 'youtube']);
});

test('a hidden page stops polling and refetches once when visible again', async () => {
	const {result} = renderHook(() => useTVHubData(base));
	await waitFor(() => expect(row(result, 'jellyfin').entries).toHaveLength(1));
	const calls = api.getResumeItems.mock.calls.length;

	Object.defineProperty(document, 'visibilityState', {configurable: true, get: () => 'hidden'});
	act(() => document.dispatchEvent(new Event('visibilitychange')));
	await act(async () => jest.advanceTimersByTime(STALE_MS * 3));
	expect(api.getResumeItems.mock.calls.length).toBe(calls);

	Object.defineProperty(document, 'visibilityState', {configurable: true, get: () => 'visible'});
	await act(async () => document.dispatchEvent(new Event('visibilitychange')));
	expect(api.getResumeItems.mock.calls.length).toBe(calls + 1);
});

test('a failed guide reads Guide not available', async () => {
	api.getLiveTvChannels.mockRejectedValue(new Error('down'));
	const {result} = renderHook(() => useTVHubData(base));
	await waitFor(() => expect(row(result, 'live').summary).toBe('Guide not available'));
});

const manyFavs = (n) => Array.from({length: n}, (_, i) => fav(`c${i + 1}`, i + 1));
const kickoff = (id, channel) => ({Id: id, ChannelId: channel, Name: `Kickoff ${id}`, StartDate: at(-1), EndDate: at(90), IsSports: true});

test('an event on channel 75 of 100 shows, fetched in the store batches of at most 50', async () => {
	api.getLiveTvChannels.mockResolvedValue({Items: manyFavs(100)});
	programs = [{Id: 'late', ChannelId: 'c75', Name: 'Late match', StartDate: at(-30), EndDate: at(60), IsSports: true}];
	api.getLiveTvPrograms.mockImplementation(async (channelIds) => ({Items: programs.filter((p) => channelIds.indexOf(p.ChannelId) >= 0)}));
	const {result} = renderHook(() => useTVHubData(base));
	await waitFor(() => expect(row(result, 'live').entries[0]).toMatchObject({title: 'Late match', action: {item: {Id: 'c75'}}}));
	const sizes = api.getLiveTvPrograms.mock.calls.map(([channelIds]) => channelIds.length);
	expect(sizes).toEqual([50, 50]);
});

test('a scope change stops the remaining guide batches', async () => {
	api.getLiveTvChannels.mockResolvedValue({Items: manyFavs(150)});
	let release;
	api.getLiveTvPrograms.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve({Items: []}); }));
	const {rerender} = renderHook((p) => useTVHubData(p), {initialProps: {...base, menuActive: false}});
	await waitFor(() => expect(release).toBeDefined());
	rerender({...base, menuActive: false, enabled: false});
	await act(async () => release());
	expect(api.getLiveTvPrograms).toHaveBeenCalledTimes(1);
});

test('offline shell with YouTube allowed: launchable YouTube, no entries, no fetch, no notice', async () => {
	const {result} = renderHook(() => useTVHubData({...base, userId: null, serverId: null, allowLive: false, allowYouTube: true, shell: true}));
	await act(async () => jest.advanceTimersByTime(STALE_MS));
	expect(ids(result)).toEqual(['jellyfin', 'youtube', 'signin']);
	expect(row(result, 'signin')).toMatchObject({entries: [], action: {type: 'signIn'}});
	expect(row(result, 'youtube')).toMatchObject({entries: [], action: {type: 'youtube'}});
	expect(row(result, 'jellyfin')).toMatchObject({summary: 'Server not reachable', entries: [], action: {type: 'retry'}});
	expect(result.current.notice).toBeNull();
	expect(api.getLiveTvChannels).not.toHaveBeenCalled();
	expect(api.getLiveTvPrograms).not.toHaveBeenCalled();
	expect(api.getResumeItems).not.toHaveBeenCalled();
});

test('a resume, a gate that reopens, or a flag toggle never announces the same kickoff again', async () => {
	programs = [kickoff('k1', 'a')];
	const props = {...base, menuActive: false};
	const {result, rerender} = renderHook((p) => useTVHubData(p), {initialProps: props});
	await waitFor(() => expect(result.current.notice).toMatchObject({id: 'kickoff:k1'}));
	act(() => result.current.dismissNotice());

	const setVisibility = async (state) => {
		Object.defineProperty(document, 'visibilityState', {configurable: true, get: () => state});
		await act(async () => document.dispatchEvent(new Event('visibilitychange')));
	};
	await setVisibility('hidden');
	await setVisibility('visible');
	await act(async () => jest.advanceTimersByTime(1000));
	expect(result.current.notice).toBeNull();

	rerender({...props, enabled: false});
	rerender(props);
	await act(async () => jest.advanceTimersByTime(1000));
	expect(result.current.notice).toBeNull();

	rerender({...props, settings: {...props.settings, hubNotices: false}});
	rerender(props);
	await act(async () => jest.advanceTimersByTime(STALE_MS));
	expect(result.current.notice).toBeNull();

	// A new kickoff still announces.
	programs = [kickoff('k1', 'a'), kickoff('k2', 'b')];
	await act(async () => jest.advanceTimersByTime(STALE_MS));
	await waitFor(() => expect(result.current.notice).toMatchObject({id: 'kickoff:k2'}));
});

test('an account switch drops the old account notice and its queue', async () => {
	programs = [kickoff('k1', 'a'), kickoff('k2', 'b')];
	const props = {...base, menuActive: false};
	const {result, rerender} = renderHook((p) => useTVHubData(p), {initialProps: props});
	await waitFor(() => expect(result.current.notice).toMatchObject({id: 'kickoff:k1'}));
	programs = [];
	setupApi('u2');
	rerender({...props, userId: 'u2'});
	expect(result.current.notice).toBeNull();
	await act(async () => jest.advanceTimersByTime(NOTICE_MS * 3));
	expect(result.current.notice).toBeNull();
});

test('a late guide reply from before a gate closed and reopened is dropped', async () => {
	let failOld;
	api.getLiveTvChannels.mockImplementationOnce(() => new Promise((resolve, reject) => { failOld = () => reject(new Error('late')); }));
	const {result, rerender} = renderHook((p) => useTVHubData(p), {initialProps: base});
	await waitFor(() => expect(failOld).toBeDefined());
	rerender({...base, enabled: false});
	rerender(base);
	await act(async () => failOld());
	await waitFor(() => expect(row(result, 'live').summary).toBe('No live events'));
	await act(async () => jest.advanceTimersByTime(1000));
	expect(row(result, 'live').summary).toBe('No live events');
});

const mixed = () => [fav('a', 1), ...Array.from({length: 120}, (_, i) => ({Id: `n${i}`, Name: `N ${i}`, ChannelNumber: String(i + 10)}))];
const programIds = () => api.getLiveTvPrograms.mock.calls.flatMap(([channelIds]) => channelIds);
const allGroup = {...base.settings, hubGroup: 'all'};

test('All channels in the background reads the favourites only; the menu return reads them all', async () => {
	api.getLiveTvChannels.mockResolvedValue({Items: mixed()});
	programs = [kickoff('fk', 'a'), {Id: 'nm', ChannelId: 'n100', Name: 'Other match', StartDate: at(-30), EndDate: at(60), IsSports: true}];
	api.getLiveTvPrograms.mockImplementation(async (channelIds) => ({Items: programs.filter((p) => channelIds.indexOf(p.ChannelId) >= 0)}));
	const props = {...base, menuActive: false, settings: allGroup};
	const {result, rerender} = renderHook((p) => useTVHubData(p), {initialProps: props});
	await waitFor(() => expect(result.current.notice).toMatchObject({id: 'kickoff:fk'}));
	expect(programIds()).toEqual(['a']);

	// The limited guide never fills the menu: loading first, then the full group.
	rerender({...props, menuActive: true});
	expect(row(result, 'live').entries).toEqual([]);
	await waitFor(() => expect(row(result, 'live').summary).toBe('2 live'));
	expect(programIds().length).toBeGreaterThan(100);
});

test('the menu returning while a limited fetch runs refetches the full group when it ends', async () => {
	api.getLiveTvChannels.mockResolvedValue({Items: mixed()});
	let release;
	api.getLiveTvPrograms.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve({Items: []}); }));
	const props = {...base, menuActive: false, settings: allGroup};
	const {result, rerender} = renderHook((p) => useTVHubData(p), {initialProps: props});
	await waitFor(() => expect(release).toBeDefined());
	rerender({...props, menuActive: true});
	await act(async () => release());
	await waitFor(() => expect(row(result, 'live').summary).toBe('No live events'));
	expect(programIds().length).toBeGreaterThan(100);
});

test('a configured group is not narrowed in the background', async () => {
	const tagged = (id, n) => ({Id: id, Name: id, ChannelNumber: String(n), Tags: ['Sport']});
	api.getLiveTvChannels.mockResolvedValue({Items: [tagged('s1', 1), tagged('s2', 2), {Id: 'x', Name: 'x', ChannelNumber: '3'}]});
	renderHook(() => useTVHubData({...base, menuActive: false, settings: {...base.settings, hubGroup: 'group:Sport'}}));
	await waitFor(() => expect(programIds()).toEqual(['s1', 's2']));
});

test('rows carry a scope that changes with the account and with a gate that reopens', async () => {
	const {result, rerender} = renderHook((p) => useTVHubData(p), {initialProps: base});
	const first = result.current.rows[0].scope;
	expect(result.current.rows.every((r) => r.scope === first)).toBe(true);
	rerender({...base, enabled: false});
	rerender(base);
	const reopened = result.current.rows[0].scope;
	expect(reopened).not.toBe(first);
	setupApi('u2');
	rerender({...base, userId: 'u2'});
	expect(result.current.rows[0].scope).not.toBe(reopened);
	await act(async () => jest.advanceTimersByTime(1000));
});
