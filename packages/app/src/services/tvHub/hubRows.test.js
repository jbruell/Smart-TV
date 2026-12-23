import {backgroundGroup, buildJellyfinRow, buildLiveRow, buildRows, groupChannels, mergeJellyfinItems, newKickoffs, liveEvents} from './hubRows';

const MIN = 60000;
const NOW = Date.parse('2026-12-19T20:00:00Z');
const at = (m) => new Date(NOW + m * MIN).toISOString();
const ch = (id, number, fav = true) => ({Id: id, Name: `Ch ${id}`, ChannelNumber: String(number), UserData: {IsFavorite: fav}});
const prog = (id, channelId, from, to, extra = {}) => ({Id: id, ChannelId: channelId, Name: `P ${id}`, StartDate: at(from), EndDate: at(to), IsSports: true, ...extra});

const guideOf = (channels, programs, lastChannelId) => ({
	all: channels,
	group: groupChannels(channels, 'favorites'),
	lastChannelId,
	programsFor: (id) => programs.filter((p) => p.ChannelId === id)
});

describe('buildLiveRow', () => {
	const channels = [ch('a', 1), ch('b', 2), ch('c', 3), ch('d', 4), ch('e', 5), ch('x', 9, false)];

	test('conference first, then earliest start, then channel number; overflow line as fourth', () => {
		const programs = [
			prog('p1', 'b', -30, 30),
			prog('p2', 'a', -30, 30),
			prog('p3', 'c', -60, 30),
			prog('conf', 'e', -10, 60, {Name: 'Bundesliga Konferenz', IsSports: false}),
			prog('p5', 'd', -5, 60),
			prog('notsport', 'd', -100, -5, {IsSports: true}),
			prog('offgroup', 'x', -5, 60)
		];
		const row = buildLiveRow({guide: guideOf(channels, programs), now: NOW, conference: 'Konferenz'});
		expect(row.summary).toBe('5 live');
		expect(row.entries.map((e) => e.id)).toEqual(['live:conf', 'live:p3', 'live:p2', 'live:all']);
		expect(row.entries[0].action).toMatchObject({type: 'channel', item: {Id: 'e'}});
		expect(row.entries[0].action.lineup.map((c) => c.Id)).toEqual(['a', 'b', 'c', 'd', 'e']);
		expect(row.entries[1].detail).toContain('30 min');
		expect(row.entries[3].action).toEqual({type: 'guide'});
	});

	test('no event falls back to the last channel watched', () => {
		const programs = [prog('news', 'x', -10, 20, {IsSports: false})];
		const row = buildLiveRow({guide: guideOf(channels, programs, 'x'), now: NOW, conference: 'Konferenz'});
		expect(row.summary).toBe('Ch x');
		expect(row.entries).toHaveLength(1);
		expect(row.entries[0]).toMatchObject({id: 'live:channel:x', detail: 'P news', action: {type: 'channel', item: {Id: 'x'}}});
	});

	test('failed guide, loading and shell', () => {
		expect(buildLiveRow({guide: {failed: true}, now: NOW})).toMatchObject({summary: 'Guide not available', entries: [], action: {type: 'guide'}});
		expect(buildLiveRow({guide: null, now: NOW})).toMatchObject({summary: '', entries: []});
		expect(buildLiveRow({shell: true})).toMatchObject({summary: 'Server not reachable', action: {type: 'retry'}});
	});
});

describe('groupChannels', () => {
	test('a category key falls back to favourites, a group key filters by tag', () => {
		const channels = [{Id: 'a', UserData: {IsFavorite: true}}, {Id: 'b', Tags: ['Sport']}];
		expect(groupChannels(channels, 'sports').map((c) => c.Id)).toEqual(['a']);
		expect(groupChannels(channels, 'group:Sport').map((c) => c.Id)).toEqual(['b']);
	});
});

describe('Jellyfin row', () => {
	const ep = (id, seriesId, extra = {}) => ({Id: id, SeriesId: seriesId, SeriesName: `S ${seriesId}`, Type: 'Episode', ParentIndexNumber: 1, IndexNumber: 2, ...extra});

	test('resume first, next up deduplicated by series, time left in the summary', () => {
		const resume = [ep('r1', 's1', {RunTimeTicks: 600000000 * 50, UserData: {PlaybackPositionTicks: 600000000 * 27}})];
		const items = mergeJellyfinItems(resume, [ep('n1', 's1'), ep('n2', 's2')]);
		expect(items.map((i) => i.Id)).toEqual(['r1', 'n2']);
		const row = buildJellyfinRow({library: {items}});
		expect(row.summary).toBe('S s1 · 23 min left');
		expect(row.entries[0]).toMatchObject({id: 'jellyfin:r1', detail: 'S1:E2 · 23 min left', action: {type: 'resume'}});
		expect(row.entries[1].detail).toBe('S1:E2 · Next episode');
	});

	test('overflow shows three entries and the overview', () => {
		const items = ['a', 'b', 'c', 'd', 'e'].map((id) => ({Id: id, Name: id, Type: 'Movie'}));
		const row = buildJellyfinRow({library: {items}});
		expect(row.entries.map((e) => e.id)).toEqual(['jellyfin:a', 'jellyfin:b', 'jellyfin:c', 'jellyfin:all']);
		expect(row.entries[3].action).toEqual({type: 'browse'});
	});

	test('failure and empty', () => {
		expect(buildJellyfinRow({library: {failed: true}}).summary).toBe('Not available');
		expect(buildJellyfinRow({library: {items: []}})).toMatchObject({summary: 'Nothing to continue', entries: []});
	});
});

test('buildRows hides Live TV and YouTube when not allowed and keeps order', () => {
	expect(buildRows({shell: true, allowLive: true, allowYouTube: true}).map((r) => r.id)).toEqual(['live', 'jellyfin', 'youtube', 'signin']);
	expect(buildRows({shell: true, allowLive: false, allowYouTube: false}).map((r) => r.id)).toEqual(['jellyfin', 'signin']);
	expect(buildRows({shell: false, allowLive: true, allowYouTube: true}).map((r) => r.id)).toEqual(['live', 'jellyfin', 'youtube']);
	expect(buildRows({shell: true}).find((r) => r.id === 'signin')).toMatchObject({entries: [], action: {type: 'signIn'}});
});

test('backgroundGroup bounds only All channels', () => {
	expect(backgroundGroup('all')).toBe('favorites');
	expect(backgroundGroup('favorites')).toBe('favorites');
	expect(backgroundGroup('group:Sport')).toBe('group:Sport');
	expect(backgroundGroup(undefined)).toBeUndefined();
});

test('newKickoffs skips announced and long running events', () => {
	const channels = [ch('a', 1), ch('b', 2)];
	const events = liveEvents({
		channels,
		programsFor: (id) => (id === 'a' ? [prog('fresh', 'a', -2, 90)] : [prog('old', 'b', -40, 50)]),
		now: NOW,
		conference: ''
	});
	expect(newKickoffs(events, new Set(), NOW).map((e) => e.program.Id)).toEqual(['fresh']);
	expect(newKickoffs(events, new Set(['fresh']), NOW)).toEqual([]);
});
