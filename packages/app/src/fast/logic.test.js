import {
	FOLLOW, boardOf, cellsOf, changeGuide, changeLibrary, createState, dueNotice, eventFocus, findEvents, focusOf, jumps, key, lineups, movieById,
	movieRows, nextEventOf, noticeText, parseEpisode, parseMovie, parseProgram, pickEpisode, removeFollow, rowsOf, sectionOf, selectedCell,
	selectedChannel, setFollow, setPerson, setUserData, tintOf, top, viewsOf, windowFrom
} from './logic';

const MIN = 60000;
const NOW = new Date(2026, 11, 23, 20, 34).getTime();
const at = (minutes) => new Date(NOW + minutes * MIN).toISOString();

const program = (Name, from, to, extra) => parseProgram({Id: `${Name}@${from}`, Name, StartDate: at(from), EndDate: at(to), ...extra});
const channel = (Id, tag) => ({Id, Name: `Channel ${Id}`, Tags: tag ? [tag] : []});
const CHANNELS = [channel('c1', 'Sport'), channel('c2', 'Deutschland'), channel('c3', 'Sport'), channel('c4', 'Sport')];
const PROGRAMS = {
	c1: [],
	c2: [program('News', -34, 26), program('Film', 26, 146), program('Late', 146, 400)],
	c3: [program('Game', -10, 100), program('Tomorrow', 24 * 60, 25 * 60)],
	c4: [program('Later', 60, 120)]
};
const movie = (Id, Name, extra = {}) => parseMovie({
	Id, Name, RunTimeTicks: 120 * MIN * 10000, DateCreated: '2026-01-01', CommunityRating: 5, ...extra
});
const MOVIES = [
	movie('m1', 'The Matrix', {UserData: {Played: true}, Genres: ['action']}),
	movie('m2', 'Matrix Reloaded', {DateCreated: '2026-05-01', Genres: ['action']}),
	movie('m3', 'A Night Out', {RunTimeTicks: 95 * MIN * 10000, CommunityRating: 8, Genres: ['action']}),
	movie('m4', 'Zebra', {UserData: {PlaybackPositionTicks: 60 * MIN * 10000}}),
	movie('m5', 'Alien', {UserData: {Played: true}, RunTimeTicks: 90 * MIN * 10000})
];
const BOXES = [
	{id: 'b1', title: 'The Matrix', items: ['m1', 'm2']},
	{id: 'b2', title: 'Seen', items: ['m1', 'm5']},
	{id: 'b3', title: 'Unseen', items: ['m2', 'm3']}
];
const stateWith = (extra) => createState({now: NOW, channels: CHANNELS, programs: PROGRAMS, movies: MOVIES, boxes: BOXES, details: {}, ...extra});
const press = (state, keys) => keys.split(' ').map((name) => key(state, name)).pop();
const inMovies = (extra) => {
	const state = stateWith(extra);
	press(state, 'YELLOW');
	return state;
};
const row = (state) => rowsOf(state)[focusOf(state).row];
const goToRow = (state, title) => {
	while (row(state).title !== title) press(state, 'DOWN');
};
const onLive = (extra) => {
	const state = stateWith(extra);
	press(state, 'GREEN');
	return state;
};
const inAll = (extra) => {
	const state = inMovies(extra);
	press(state, 'CHDN');
	return state;
};
const ids = (state) => rowsOf(state).slice(1).flatMap((line) => line.items.map((item) => item.id));

describe('programmes', () => {
	const sport = {Genres: ['Sport']};
	const parse = (Name, extra) => program(Name, 0, 60, {...sport, ...extra});

	test('a sport title gives the two sides, the competition and the matchday', () => {
		expect(parse('Live PL: Crystal Palace - FC Arsenal, 17. Spieltag')).toMatchObject({
			live: true, sport: 'Football', title: 'Crystal Palace – FC Arsenal', teams: ['Crystal Palace', 'FC Arsenal'], league: 'Premier League',
			info: '17. Spieltag'
		});
		expect(parse('Live NFL: A @ B, Week 16')).toMatchObject({teams: ['A', 'B'], league: 'NFL'});
		expect(program('NFL LIVE', 0, 60, {EpisodeTitle: 'WEEK 16: Sunday Night: A at B'})).toMatchObject({
			live: true, sport: 'American football', teams: ['A', 'B'], league: 'NFL'
		});
	});

	test('sessions, rounds and magazines are no matches', () => {
		const darts = {title: 'Darts World Championship', league: 'Darts World Championship', teams: []};
		expect(parse('Live World Darts Championship 26/27: Tag 14 - Session 1')).toMatchObject({...darts, info: 'Day 14, session 1'});
		expect(parse('Darts Live - WM 3. Runde, WM 2027')).toMatchObject({...darts, info: '3. Runde'});
		expect(parse('Live PL: Match of the Week: Die Analyse, NEW - MCI, 17. Spieltag').teams).toEqual([]);
		expect(parse('Volleyball Live - Bundesliga VC Wiesbaden - USC Münster')).toMatchObject({sport: 'Volleyball', teams: []});
	});

	test('an announcement is never live, and only Eurosport shows sport without saying Live', () => {
		for (const name of ['Es folgt: Live Darts - A - B', 'Es folgt Live Snooker']) {
			expect(parse(name, {ChannelName: 'Eurosport 1'})).toMatchObject({live: false, onTv: false, teams: []});
		}
		expect(parse('Snooker: Scottish Open', {ChannelName: 'Eurosport 1'})).toMatchObject({onTv: true, live: false, title: 'Snooker Scottish Open'});
		expect(parse('Snooker: Scottish Open', {ChannelName: 'Sport1'}).onTv).toBe(false);
		expect(program('Tagesschau', 0, 15, {Genres: ['News']})).toMatchObject({live: false, sport: null, title: 'Tagesschau'});
	});

	test('the bouquets start with All channels, and channels without a guide come last', () => {
		const names = lineups(CHANNELS, PROGRAMS, NOW).map(({name, channels}) => [name, channels.map((entry) => entry.Id).join(' ')]);
		expect(names).toEqual([['All channels', 'c2 c3'], ['Deutschland', 'c2'], ['Sport', 'c3 c4 c1']]);
	});

	test('a gap in the guide is a cell of its own', () => {
		const cells = cellsOf(stateWith(), CHANNELS[2]);
		expect(cells.map((cell) => cell.program?.title)).toEqual(['Game', undefined, 'Tomorrow', undefined]);
	});
});

const EVENT_CHANNELS = Array.from({length: 6}, (_, i) => channel(`e${i}`, i ? 'Sport' : undefined));
const event = (Name, from, to, extra) => program(Name, from, to, {Genres: ['Sport'], ...extra});
const EVENTS = {
	e0: [event('Live Handball: A - B', -10, 100)],
	e1: [event('Snooker: Open', -20, 100, {ChannelName: 'Eurosport 1'}), event('Live NBA: C - D', 90, 200)],
	e2: [event('Live PL: Crystal Palace - FC Arsenal', -5, 100)],
	e3: [event('Live PL: Crystal Palace - FC Arsenal', -30, 25), event('Live Tennis: E - F', 30, 60)],
	e4: [event('Ski: Slalom', -5, 60, {ChannelName: 'Eurosport 2'})],
	e5: [event('Live NFL: G @ H', -5, 100), event('Live NHL: I @ J', 30 * 60, 31 * 60)]
};
const FOLLOW_MORE = [...FOLLOW, ...['Handball', 'Tennis', 'Basketball', 'Ice hockey'].map((sp) => ({v: sp, sp, k: 'sport', p: 1}))];
const withEvents = (extra) => createState({now: NOW, channels: EVENT_CHANNELS, programs: EVENTS, follow: FOLLOW_MORE, ...extra});
const titles = (events) => events.map((entry) => entry.title);
const tileOf = (state) => (boardOf(state).tiles[eventFocus(state)] || boardOf(state).choose).event.title;

describe('now', () => {
	test('sport that is not followed is not shown', () => {
		const {on, later} = findEvents(EVENT_CHANNELS, EVENTS, FOLLOW, NOW);
		expect(titles(on)).toEqual(['Crystal Palace – FC Arsenal', 'G – H', 'Snooker Open']);
		expect(later).toEqual([]);
		expect(viewsOf(withEvents({follow: FOLLOW})).names).toEqual(['All sports', 'Football', 'American football', 'Snooker']);
		expect(boardOf(withEvents({follow: []})).tiles).toEqual([]);
	});

	test('live events come first by level, then the replays', () => {
		const {on, later} = findEvents(EVENT_CHANNELS, EVENTS, FOLLOW_MORE, NOW);
		expect(titles(on)).toEqual(['Crystal Palace – FC Arsenal', 'G – H', 'A – B', 'Snooker Open']);
		expect(on[0]).toMatchObject({count: 2, channel: EVENT_CHANNELS[2]});
		expect(titles(later)).toEqual(['E – F', 'C – D']);
	});

	test('the board has one large event, the other live ones and the later ones apart', () => {
		const {title, tiles} = boardOf(withEvents());
		expect(title).toBe('On now');
		expect(tiles.map((tile) => [tile.big, tile.late])).toEqual([
			[true, false], [false, false], [false, false], [false, false], [false, true], [false, true]
		]);
	});

	test('with nothing live the next event is the large one, also from a later day', () => {
		const later = boardOf(withEvents({programs: {e1: [EVENTS.e1[1]], e3: [EVENTS.e3[1]]}}));
		expect(later.title).toBe('Nothing live. Next:');
		expect(later.tiles.map((tile) => [tile.event.title, tile.big])).toEqual([['E – F', true], ['C – D', false]]);
		expect(titles(boardOf(withEvents({programs: {e5: [EVENTS.e5[1]]}})).tiles.map((tile) => tile.event))).toEqual(['I – J']);
		expect(boardOf(withEvents({programs: {}}))).toMatchObject({title: '', tiles: []});
	});

	test('the arrows go to the nearest tile and stay in their part up and down', () => {
		const state = withEvents();
		press(state, 'DOWN');
		expect(tileOf(state)).toBe('G – H');
		press(state, 'DOWN');
		expect(tileOf(state)).toBe('Snooker Open');
		press(state, 'RIGHT');
		expect(tileOf(state)).toBe('A – B');
		press(state, 'RIGHT');
		expect(state.pick.id).toBe('sports');
		press(state, 'UP');
		expect(tileOf(state)).toBe('C – D');
		press(state, 'UP');
		expect(tileOf(state)).toBe('E – F');
		press(state, 'DOWN');
		expect(tileOf(state)).toBe('C – D');
		press(state, 'LEFT');
		expect(tileOf(state)).toBe('Crystal Palace – FC Arsenal');
	});

	test('CH walks the sports of the board, and a sport that ends gives All sports', () => {
		const state = withEvents();
		expect(viewsOf(state).names).toEqual(['All sports', 'Football', 'American football', 'Handball', 'Snooker', 'Tennis', 'Basketball']);
		press(state, 'CHUP');
		expect(viewsOf(state).index).toBe(6);
		expect(titles(boardOf(state).tiles.map((tile) => tile.event))).toEqual(['C – D']);
		state.now += 201 * MIN;
		expect(viewsOf(state).index).toBe(0);
	});

	test('the focus stays with its event while the board holds it', () => {
		const state = withEvents();
		press(state, 'DOWN');
		state.now += 40 * MIN;
		expect(tileOf(state)).toBe('G – H');
		state.now += 61 * MIN;
		expect(tileOf(state)).toBe(boardOf(state).tiles[0].event.title);
	});

	test('OK watches a live event and shows a later one in the guide', () => {
		const state = withEvents();
		expect(press(state, 'OK')).toEqual({type: 'channel', channel: EVENT_CHANNELS[2], lineup: state.lineups[0].channels});
		press(state, 'RIGHT');
		expect(press(state, 'OK')).toBeNull();
		expect(state.page).toBe('live');
		expect(selectedChannel(state).Id).toBe('e3');
		expect(selectedCell(state).program.title).toBe('E – F');
	});

	test('a later event on a channel of no bouquet only says when and where', () => {
		const state = withEvents({programs: {e0: [event('Live Tennis: E - F', 30, 60)]}});
		press(state, 'OK');
		expect(state).toMatchObject({page: 'now', message: '21:04 on Channel e0'});
	});
});

describe('Live TV keys', () => {
	test('RIGHT and LEFT walk the programmes, and LEFT on the current one does nothing', () => {
		const state = onLive();
		press(state, 'RIGHT');
		expect(selectedCell(state).program.title).toBe('Film');
		press(state, 'LEFT LEFT');
		expect(selectedCell(state).program.title).toBe('News');
		expect(state.live.zone).toBe('grid');
	});

	test('a time jump moves the window, and DOWN returns to the channels', () => {
		const state = onLive();
		press(state, 'UP RIGHT');
		expect(new Date(windowFrom(state)).getHours()).toBe(21);
		expect(selectedCell(state).program.title).toBe('Film');
		press(state, 'DOWN');
		expect(state.live.zone).toBe('grid');
	});

	test('the window shows the selected programme when RIGHT leaves it', () => {
		const state = onLive();
		press(state, 'DOWN RIGHT RIGHT');
		expect(selectedCell(state).program.title).toBe('Tomorrow');
		expect(windowFrom(state)).toBeLessThanOrEqual(NOW + 24 * 60 * MIN);
		expect(windowFrom(state) + 210 * MIN).toBeGreaterThan(NOW + 24 * 60 * MIN);
	});

	test('OK watches the channel now, also from a later programme', () => {
		const state = onLive();
		const watch = {type: 'channel', channel: CHANNELS[2], lineup: [CHANNELS[1], CHANNELS[2]]};
		expect(press(state, 'DOWN OK')).toEqual(watch);
		expect(press(state, 'RIGHT OK')).toEqual(watch);
	});

	test('OK watches a channel without a programme too', () => {
		const state = onLive();
		press(state, 'CHUP DOWN');
		expect(press(state, 'OK')).toMatchObject({type: 'channel', channel: {Name: 'Channel c4'}});
	});

	test('CH changes the bouquet and starts at its first channel and now', () => {
		const state = onLive();
		press(state, 'RIGHT CHUP');
		expect(state.live).toMatchObject({group: 2, channel: 0, at: 0});
		press(state, 'CHDN');
		expect(state.live.group).toBe(0);
	});
});

const show = (Id, Name, extra) => movie(Id, Name, {Type: 'Series', RunTimeTicks: 0, Genres: ['drama'], ...extra});
const SHOWS = [
	show('s1', 'Bravo', {UserData: {UnplayedItemCount: 3}, DateCreated: '2026-02-01', ProductionYear: 2020}),
	show('s2', 'Castle', {UserData: {UnplayedItemCount: 1}, CommunityRating: 9}),
	show('s3', 'Delta', {UserData: {UnplayedItemCount: 0, Played: true}, DateCreated: '2026-03-01', Genres: ['comedy']}),
	show('s4', 'Echo', {UserData: {UnplayedItemCount: 2}})
];
const ANIME = [show('a1', 'Akira Tales', {UserData: {UnplayedItemCount: 5}})];
const episode = (SeriesId, season, number, extra) => parseEpisode({
	Id: `${SeriesId}-${season}-${number}`, SeriesId, Name: `Part ${number}`, ParentIndexNumber: season, IndexNumber: number, Type: 'Episode',
	RunTimeTicks: 40 * MIN * 10000, ...extra
});
const STARTED = {UserData: {PlaybackPositionTicks: 10 * MIN * 10000}};
const WATCHED = {UserData: {Played: true}};

describe('page keys', () => {
	test('the colour keys open the pages from everywhere, also from an open filter', () => {
		const state = inAll();
		press(state, 'UP OK');
		expect(state.choice.key).toBe('genre');
		press(state, 'RED');
		expect(state).toMatchObject({page: 'now', choice: null});
		press(state, 'GREEN');
		expect(state.page).toBe('live');
		press(state, 'YELLOW');
		expect(state.page).toBe('movies');
	});

	test('BLUE opens TV Shows and from there Anime, 0 opens Search and from there the settings and back', () => {
		const state = stateWith({shows: SHOWS, anime: ANIME});
		const seen = ['BLUE', 'BLUE', 'BLUE', '0', 'BLUE', 'CHDN', 'BLUE'].map((name) => {
			expect(key(state, name)).toBeNull();
			return state.page;
		});
		expect(seen).toEqual(['shows', 'anime', 'shows', 'search', 'shows', 'all', 'anime']);
		press(state, 'BLUE OK');
		expect(state).toMatchObject({page: 'title', library: 'shows'});
		press(state, 'BLUE');
		expect(state).toMatchObject({page: 'anime', message: ''});
		expect(press(state, '0 0')).toBeNull();
		expect(state.page).toBe('settings');
		press(state, '0');
		expect(state.page).toBe('search');
	});

	test('without an Anime library BLUE stays on TV Shows, and an open Anime page becomes TV Shows', () => {
		const state = stateWith();
		press(state, 'BLUE BLUE CHDN');
		expect(sectionOf(state)).toBe('anime');
		changeLibrary(state, {shows: SHOWS, anime: null, next: []});
		expect(state).toMatchObject({page: 'shows', library: 'shows'});
		expect(focusOf(state).item.id).toBe('s1');
		press(state, 'BLUE');
		expect(state.page).toBe('shows');
	});

	test('LEFT at the edge changes no page', () => {
		for (const open of ['RED', 'GREEN', 'YELLOW']) {
			const state = stateWith();
			press(state, open);
			const {page} = state;
			press(state, 'LEFT LEFT LEFT');
			expect(state.page).toBe(page);
		}
	});

	test('CH walks the views of Movies and wraps around', () => {
		const state = inMovies();
		const seen = ['CHDN', 'CHDN', 'CHDN', 'CHDN', 'CHUP'].map((name) => {
			press(state, name);
			return state.page;
		});
		expect(seen).toEqual(['all', 'genres', 'collections', 'movies', 'collections']);
	});
});

describe('movies', () => {
	test('the rows come in a fixed order and hold what their titles say', () => {
		const rows = movieRows(MOVIES, BOXES);
		expect(rows.map(({title, items}) => [title, items.map((item) => item.id).join(' ')])).toEqual([
			['Continue', 'm4'],
			['New, not watched', 'm2 m3 m4'],
			['Next in a collection you started', 'm2'],
			['Best rated, not watched', 'm3 m2 m4'],
			['Short evening: under 100 minutes', 'm3'],
			['Collections', 'b1 b2 b3']
		]);
		expect(movieRows([], [])).toEqual([]);
	});

	test('a started movie shows how far it is', () => {
		expect(MOVIES[3]).toMatchObject({pos: 50, min: 120, played: false});
	});

	test('the tint is a dark colour from the picture, and neutral without one', () => {
		expect(tintOf({ImageBlurHashes: {Backdrop: {tag: 'LEHV6nWB2yk8pyo0adR*.7kCMdnj'}}})).toMatch(/^\d+,\d+,\d+$/);
		expect(tintOf({})).toBe('26,26,30');
	});

	test('All movies starts on the first poster, A to Z without the article', () => {
		const state = inAll({onePoster: false});
		expect(focusOf(state)).toMatchObject({row: 1, column: 0, item: {id: 'm5'}});
		expect(ids(state)).toEqual(['m5', 'm1', 'm2', 'm3', 'm4']);
	});

	test('the filter cards open a choice, RETURN keeps the old value', () => {
		const state = inAll({onePoster: false});
		press(state, 'UP OK');
		expect(state.choice.options).toEqual([{value: 'All', count: 5}, {value: 'Action', count: 3}]);
		press(state, 'DOWN RETURN');
		expect(state.filters.movies.genre).toBe('All');
		press(state, 'OK DOWN OK');
		expect(state).toMatchObject({choice: null, filters: {movies: {genre: 'Action'}}});
		expect(focusOf(state).item.id).toBe('genre');
		press(state, 'RIGHT RIGHT OK DOWN DOWN OK');
		expect(ids(state)).toEqual(['m1']);
	});

	test('filters combine, stay over a change of view, and an empty result leaves the filter bar', () => {
		const state = inAll({onePoster: false});
		press(state, 'UP RIGHT RIGHT OK DOWN OK LEFT LEFT OK DOWN OK');
		expect(ids(state)).toEqual(['m2', 'm3']);
		press(state, 'CHDN CHUP');
		expect(ids(state)).toEqual(['m2', 'm3']);
		state.filters.movies = {genre: 'Action', sort: 'A to Z', show: 'Watched'};
		changeLibrary(state, {movies: MOVIES.map((entry) => ({...entry, played: false}))});
		expect(ids(state)).toEqual([]);
		expect(focusOf(state).item.id).toBe('genre');
	});

	test('1 takes the next order, and a digit jumps to its letters', () => {
		const state = inAll({onePoster: false});
		press(state, '1');
		expect(state.filters.movies.sort).toBe('Newest');
		expect(focusOf(state).item.id).toBe('m2');
		press(state, '1 1');
		expect(state.filters.movies.sort).toBe('A to Z');
		press(state, '6');
		expect(focusOf(state).item.id).toBe('m1');
		press(state, '4');
		expect(focusOf(state).item.id).toBe('m1');
		press(state, 'UP 1');
		expect(focusOf(state).row).toBe(0);
		press(state, 'YELLOW 6');
		expect(focusOf(state)).toMatchObject({row: 0, column: 0});
	});

	test('a collection stands for two or more of its titles, each title only once', () => {
		const boxes = [{id: 'b1', title: 'Zed', items: ['m1', 'm2']}, {id: 'b2', title: 'Other', items: ['m2', 'm3']}];
		const state = inAll({boxes});
		expect(ids(state)).toEqual(['m5', 'm3', 'm4', 'b1']);
		expect(rowsOf(state)[1].items[3].count).toBe(2);
		expect(top(state).count).toBe(5);
		press(state, 'RIGHT RIGHT RIGHT OK');
		expect(state.page).toBe('collection');
		press(state, 'RETURN');
		state.filters.movies = {genre: 'All', sort: 'A to Z', show: 'Watched'};
		expect(ids(state)).toEqual(['m5', 'm1']);
		expect(ids(inAll({boxes, onePoster: false}))).toEqual(['m5', 'm1', 'm2', 'm3', 'm4']);
	});

	test('Genres opens a genre, and RETURN comes back to it with all genres again', () => {
		const movies = [...MOVIES, movie('m6', 'Drum', {Genres: ['drama']})];
		const state = inMovies({movies});
		press(state, 'CHDN CHDN');
		expect(rowsOf(state)[0].items.map((item) => [item.id, item.count])).toEqual([['Action', 3], ['Drama', 1]]);
		press(state, 'RIGHT OK');
		expect(state).toMatchObject({page: 'all', filters: {movies: {genre: 'Drama'}}});
		expect(focusOf(state).item.id).toBe('m6');
		press(state, 'RETURN');
		expect(state).toMatchObject({page: 'genres', filters: {movies: {genre: 'All'}}});
		expect(focusOf(state).item.id).toBe('Drama');
	});

	test('Collections holds every collection with a library title and opens it', () => {
		const state = inMovies({boxes: [...BOXES, {id: 'b4', title: 'Gone', items: ['nope']}]});
		press(state, 'CHUP');
		expect(rowsOf(state)[0].items.map((item) => [item.id, item.count])).toEqual([['b1', 2], ['b2', 2], ['b3', 2]]);
		press(state, 'OK');
		expect(state.page).toBe('collection');
	});

	test('RETURN goes from a view to the overview as it was left', () => {
		const state = inMovies();
		press(state, 'RIGHT CHDN RETURN');
		expect(state.page).toBe('movies');
		expect(focusOf(state).column).toBe(0);
		press(state, 'CHUP');
		expect(state.page).toBe('collections');
		press(state, 'RETURN');
		expect(state.page).toBe('movies');
	});

	test('RETURN goes up one level and restores the place', () => {
		const state = inMovies();
		goToRow(state, 'Best rated, not watched');
		expect(press(state, 'RIGHT OK')).toEqual({type: 'title', id: 'm2'});
		press(state, 'RETURN');
		expect(state.page).toBe('movies');
		expect(focusOf(state).item.id).toBe('m2');
		expect(row(state).title).toBe('Best rated, not watched');
	});

	test('new data keeps the row and the column', () => {
		const state = inMovies();
		goToRow(state, 'New, not watched');
		press(state, 'RIGHT');
		changeLibrary(state, {movies: [...MOVIES, movie('m6', 'Fresh', {DateCreated: '2026-12-01'})]});
		expect(focusOf(state)).toMatchObject({column: 1, item: {id: 'm2'}});
	});

	test('the focus stays in its row when Continue appears above and goes again', () => {
		const state = inMovies({movies: MOVIES.filter(({id}) => id !== 'm4')});
		press(state, 'RIGHT');
		expect(focusOf(state)).toMatchObject({row: 0, column: 1});
		setUserData(state, 'm2', {PlaybackPositionTicks: 60 * MIN * 10000});
		expect(row(state).title).toBe('New, not watched');
		expect(focusOf(state)).toMatchObject({row: 1, column: 1});
		setUserData(state, 'm2', {PlaybackPositionTicks: 0, Played: true});
		expect(row(state).title).toBe('New, not watched');
		expect(focusOf(state)).toMatchObject({row: 0, column: 0, item: {id: 'm3'}});
	});
});

describe('title page', () => {
	const openFirst = (extra) => {
		const state = inMovies(extra);
		press(state, 'OK');
		return state;
	};

	test('a started movie offers Continue first', () => {
		const state = openFirst();
		expect(focusOf(state).item.title).toBe('Continue, 60 min left');
		expect(press(state, 'OK')).toMatchObject({type: 'play', resume: true, movie: {id: 'm4'}});
		expect(press(state, 'RIGHT OK')).toMatchObject({type: 'play', resume: false});
	});

	test('it shows the cast, the collection and similar titles', () => {
		const details = {m2: {cast: [{id: 'p1', name: 'Keanu', role: 'Neo'}], similar: ['m3', 'unknown']}};
		const state = inMovies({details});
		goToRow(state, 'New, not watched');
		press(state, 'OK');
		expect(rowsOf(state).map(({title, items}) => [title, items.length])).toEqual([
			['', 3], ['Cast', 1], ['The Matrix collection', 2], ['Similar in your library', 1]
		]);
		expect(press(state, 'DOWN OK')).toEqual({type: 'person', id: 'p1'});
		setPerson(state, 'p1', [MOVIES[1], movie('x', 'Elsewhere')]);
		expect(rowsOf(state)[0].items.map((item) => item.title)).toEqual(['Matrix Reloaded', 'Elsewhere']);
	});

	test('a movie played for the first time has the focus on Continue', () => {
		const state = inMovies();
		goToRow(state, 'New, not watched');
		expect(press(state, 'OK OK')).toMatchObject({type: 'play', resume: false, movie: {id: 'm2'}});
		setUserData(state, 'm2', {PlaybackPositionTicks: 60 * MIN * 10000});
		expect(press(state, 'OK')).toMatchObject({type: 'play', resume: true, movie: {id: 'm2'}});
	});

	test('a mark keeps the focus when the server refuses it', () => {
		const state = openFirst();
		press(state, 'RIGHT RIGHT OK');
		setUserData(state, 'm4', {Played: false, PlaybackPositionTicks: 60 * MIN * 10000});
		expect(focusOf(state)).toMatchObject({column: 2, item: {id: 'watched'}});
	});

	test('the marks change at once', () => {
		const state = openFirst();
		expect(press(state, 'RIGHT RIGHT OK')).toEqual({type: 'watched', id: 'm4', value: true});
		expect(rowsOf(state)[0].items.map((item) => item.title)).toEqual(['Play', 'Mark as not watched', 'Add to favourites']);
		expect(focusOf(state).item.id).toBe('watched');
		expect(press(state, 'RIGHT OK')).toEqual({type: 'favourite', id: 'm4', value: true});
		expect(focusOf(state).item.title).toBe('Remove favourite');
		setUserData(state, 'm4', {IsFavorite: false});
		expect(focusOf(state).item.title).toBe('Add to favourites');
	});
});

describe('a new guide', () => {
	test('with fewer bouquets and channels the selection stays inside it', () => {
		const state = onLive();
		press(state, 'CHUP DOWN DOWN');
		expect(state.live).toMatchObject({group: 2, channel: 2});
		changeGuide(state, {channels: CHANNELS.slice(1, 3), programs: PROGRAMS});
		expect(state.live).toMatchObject({group: 2, channel: 0});
		changeGuide(state, {channels: CHANNELS.slice(1, 2), programs: PROGRAMS});
		expect(state.live).toMatchObject({group: 1, channel: 0});
		changeGuide(state, {channels: [], programs: {}});
		expect(state.live).toMatchObject({group: 0, channel: 0});
		expect(press(state, 'OK')).toBeNull();
	});

	test('the focus moves to the last channel that is still on', () => {
		const state = onLive();
		press(state, 'DOWN');
		state.now += 121 * MIN;
		changeGuide(state);
		expect(selectedCell(state).program.title).toBe('Film');
	});
});

describe('a guide without any programme', () => {
	test('All channels holds every channel, and OK watches one in every bouquet', () => {
		const state = onLive({programs: {}});
		expect(state.lineups[0].channels).toHaveLength(4);
		expect(press(state, 'OK')).toEqual({type: 'channel', channel: CHANNELS[0], lineup: state.lineups[0].channels});
		expect(press(state, 'CHDN OK')).toEqual({type: 'channel', channel: CHANNELS[1], lineup: [CHANNELS[1]]});
		press(state, 'UP');
		expect(state.live.zone).toBe('grid');
	});

	test('a guide that turns empty at a later time goes back to now', () => {
		const state = onLive();
		Object.assign(state.live, {at: NOW + 24 * 60 * MIN, from: NOW + 23 * 60 * MIN});
		changeGuide(state, {programs: {}});
		expect(windowFrom(state)).toBeLessThanOrEqual(NOW);
		expect(selectedCell(state).end).toBeGreaterThan(windowFrom(state));
	});
});

describe('library data that arrives late', () => {
	test('All movies opened before the library starts on the first poster', () => {
		const state = stateWith({movies: []});
		press(state, 'YELLOW CHDN');
		rowsOf(state);
		changeLibrary(state, {movies: MOVIES});
		expect(focusOf(state).row).toBe(1);
	});

	test('the overview keeps its row when Continue appears while another view is open', () => {
		const state = inMovies({movies: MOVIES.filter(({id}) => id !== 'm4')});
		press(state, 'RIGHT CHDN');
		setUserData(state, 'm5', {PlaybackPositionTicks: 60 * MIN * 10000});
		press(state, 'RETURN');
		expect(row(state).title).toBe('New, not watched');
		expect(focusOf(state).item.id).toBe('m3');
	});
});

describe('one event on several channels', () => {
	const channelsOf = (...names) => names.map((Id) => ({Id, Name: Id, Tags: []}));
	const on = (Name, from, ChannelName) => program(Name, from, from + 60, {Genres: ['Sport'], ChannelName});

	test('a channel that says Live names it, and each channel counts once', () => {
		const programs = {
			eu: [on('Snooker: Masters', -10, 'Eurosport 1')],
			sky: [on('Live Snooker: Masters', -10, 'Sky'), on('Live Snooker: Masters', 20, 'Sky')]
		};
		const [first] = findEvents(channelsOf('eu', 'sky'), programs, FOLLOW, NOW).on;
		expect(first).toMatchObject({live: true, count: 2, channel: {Id: 'sky'}});
	});

	test('today ends at 06:00 and a time jump keeps its hour', () => {
		const now = new Date(2027, 2, 27, 20, 0).getTime();
		const later = (Id, day, hour) => ({...on('Live Tennis: C - D', 0), id: Id, start: new Date(2027, 2, day, hour, 30).getTime(), end: now + 36 * 60 * MIN});
		const programs = {a: [{...on('Live Darts: A - B', 0), start: now - MIN, end: now + MIN}, later('x', 28, 6)]};
		const state = createState({now, channels: channelsOf('a'), programs});
		expect(findEvents(state.channels, programs, FOLLOW, now).later).toEqual([]);
		expect(new Date(jumps(state).find((jump) => jump.name === 'Tomorrow 20:15').at).getHours()).toBe(20);
	});
});

describe('leaving', () => {
	test.each(['RED', 'GREEN', 'YELLOW'])('a second RETURN within three seconds closes the app after %s', (name) => {
		const state = stateWith();
		press(state, name);
		expect(press(state, 'RETURN')).toBeNull();
		expect(state.message).toBe('Press RETURN again to close Moonfin');
		state.now += 4000;
		expect(press(state, 'RETURN')).toBeNull();
		state.now += 2000;
		expect(press(state, 'RETURN')).toEqual({type: 'exit'});
	});

	test('without confirmation one RETURN closes', () => {
		expect(press(stateWith({closeOnBack: true}), 'RETURN')).toEqual({type: 'exit'});
	});

	test.each(['EXIT', 'GUIDE'])('%s goes to Live TV from every page', (name) => {
		for (const way of ['RED', 'YELLOW', 'YELLOW OK', 'YELLOW CHDN UP OK']) {
			const state = stateWith();
			press(state, `${way} ${name}`);
			expect(state).toMatchObject({page: 'live', choice: null});
		}
	});
});

describe('TV Shows and Anime', () => {
	const NEXT = [
		episode('s2', 2, 4, STARTED), episode('m4', 1, 1), episode('s2', 2, 5), episode('a1', 1, 2), episode('s3', 1, 1)
	];
	const inShows = (extra) => {
		const state = stateWith({shows: SHOWS, anime: ANIME, next: NEXT, ...extra});
		press(state, 'BLUE');
		return state;
	};
	const rowIds = (state) => rowsOf(state).map(({title, items}) => [title, items.map((item) => item.id).join(' ')]);

	test('the overview of each library has its own rows in a fixed order', () => {
		const state = inShows();
		expect(rowIds(state)).toEqual([
			['Next episode', 's2-2-4 s3-1-1'],
			['More with new episodes', 's1 s4'],
			['New in the library', 's3 s1 s2 s4'],
			['Best rated', 's2 s1 s3 s4']
		]);
		expect(rowsOf(state)[0].items[0]).toMatchObject({name: 'Castle', sub: 'Season 2, episode 4', pos: 25});
		press(state, 'BLUE');
		expect(rowIds(state)).toEqual([['Next episode', 'a1-1-2'], ['New in the library', 'a1'], ['Best rated', 'a1']]);
		expect(press(state, 'OK')).toEqual({type: 'title', id: 'a1'});
	});

	test('New and Best rated stop after twelve shows', () => {
		const many = Array.from({length: 20}, (_, i) => show(`x${i}`, `Show ${i}`));
		expect(rowsOf(inShows({shows: many, next: []})).map((entry) => entry.items.length)).toEqual([12, 12]);
	});

	test('CH walks three views, and each library names its own', () => {
		const state = inShows();
		expect(viewsOf(state)).toEqual({label: 'View', names: ['Overview', 'All shows', 'Genres'], index: 0});
		const seen = ['CHDN', 'CHDN', 'CHDN', 'CHUP'].map((name) => {
			press(state, name);
			return state.page;
		});
		expect(seen).toEqual(['all', 'genres', 'shows', 'genres']);
		press(state, 'BLUE');
		expect(viewsOf(state).names).toEqual(['Overview', 'All anime', 'Genres']);
	});

	test('each library keeps its own filters, letters and genres', () => {
		const state = inShows();
		press(state, 'YELLOW CHDN 1 UP OK DOWN OK BLUE CHDN');
		expect(ids(state)).toEqual(['s1', 's2', 's3', 's4']);
		expect(focusOf(state)).toMatchObject({row: 1, column: 0});
		press(state, '3');
		expect(focusOf(state).item.id).toBe('s3');
		press(state, 'UP RIGHT RIGHT OK DOWN DOWN OK');
		expect(ids(state)).toEqual(['s3']);
		press(state, 'CHDN');
		expect(rowsOf(state)[0].items.map((item) => [item.id, item.count])).toEqual([['Drama', 3], ['Comedy', 1]]);
		press(state, 'RIGHT OK RETURN');
		expect(state.page).toBe('genres');
		expect(focusOf(state).item.id).toBe('Comedy');
		press(state, 'RETURN');
		expect(state.page).toBe('shows');
		expect(state.filters.movies).toEqual({genre: 'Action', sort: 'Newest', show: 'All'});
	});

	test('a collection groups two shows of the open library and counts the titles of all', () => {
		const boxes = [{id: 'b1', title: 'Both', items: ['s1', 's2', 'm1']}, {id: 'b2', title: 'Mixed', items: ['s3', 'm5']}];
		const state = inShows({boxes});
		press(state, 'CHDN');
		expect(ids(state)).toEqual(['b1', 's3', 's4']);
		expect(rowsOf(state)[1].items[0].count).toBe(3);
		changeLibrary(state, {onePoster: false});
		expect(ids(state)).toEqual(['s1', 's2', 's3', 's4']);
		press(state, 'YELLOW CHUP RIGHT OK');
		expect(ids(state)).toEqual([]);
		expect(rowsOf(state)[0].items.map((item) => item.id)).toEqual(['s3', 'm5']);
	});
});

describe('the episode to play', () => {
	const pick = (episodes, nextUp) => pickEpisode(episodes, nextUp).id;

	test('it is Next Up, else the started one, else the first not watched one', () => {
		const list = [episode('s1', 1, 1, WATCHED), episode('s1', 1, 2), episode('s1', 1, 3, STARTED)];
		expect(pick(list, 's1-1-2')).toBe('s1-1-2');
		expect(pick(list)).toBe('s1-1-3');
		expect(pick(list.slice(0, 2))).toBe('s1-1-2');
	});

	test('it is the first one of a show that is watched or not started, and never a special', () => {
		expect(pick([episode('s1', 1, 1), episode('s1', 1, 2)], 's1-1-2')).toBe('s1-1-1');
		expect(pick([episode('s1', 1, 1, WATCHED), episode('s1', 1, 2, WATCHED)])).toBe('s1-1-1');
		expect(pick([episode('s1', 1, 1, WATCHED), episode('s1', 1, 2), episode('s1', 0, 1, STARTED)], 's1-0-1')).toBe('s1-1-2');
		expect(pick([episode('s1', 0, 1)])).toBe('s1-0-1');
		expect(pickEpisode([])).toBeNull();
	});
});

describe('show page', () => {
	const EPISODES = [
		episode('s1', 1, 1, WATCHED), episode('s1', 1, 2, WATCHED), episode('s1', 2, 1, WATCHED), episode('s1', 2, 2, STARTED), episode('s1', 2, 3),
		episode('s1', 0, 1)
	];
	const detailsWith = (play, episodes = EPISODES) => ({s1: {
		cast: [{id: 'p1', name: 'Al'}], similar: ['m1', 's2'], raw: {}, episodes, play: episodes.find(({id}) => id === play)
	}});
	const onShow = (extra) => {
		const state = stateWith({shows: SHOWS, anime: ANIME, details: detailsWith('s1-2-2'), ...extra});
		press(state, 'BLUE OK');
		return state;
	};
	const openIds = (state) => rowsOf(state).find((entry) => entry.kind === 'episode').items.map((item) => item.id);

	test('it has the buttons, the seasons, the episodes and then what a movie has', () => {
		const state = onShow({boxes: [{id: 'b1', title: 'Pair', items: ['s1', 'm1']}]});
		expect(rowsOf(state).map((entry) => entry.title)).toEqual(['', 'Seasons', '', 'Cast', 'Pair collection', 'Similar in your library']);
		expect(rowsOf(state)[0].items.map((item) => item.title)).toEqual(['Continue season 2, episode 2', 'Mark as watched', 'Add to favourites']);
		expect(rowsOf(state)[1].items.map((item) => [item.id, item.title, item.count])).toEqual([
			['season-1', 'Season 1', 2], ['season-2', 'Season 2', 3], ['season-0', 'Specials', 1]
		]);
		expect(press(state, 'OK')).toMatchObject({type: 'play', resume: true, movie: {id: 's1-2-2'}});
	});

	test('one season has no season row and names its episodes', () => {
		const state = onShow({details: detailsWith('s1-1-1', EPISODES.slice(0, 2))});
		expect(rowsOf(state).slice(0, 2).map((entry) => entry.title)).toEqual(['', 'Episodes']);
		expect(focusOf(state).item.title).toBe('Play season 1, episode 1');
		expect(press(state, 'OK')).toMatchObject({type: 'play', resume: false});
	});

	test('DOWN comes to the open season, LEFT and RIGHT change the episodes, OK goes to them', () => {
		const state = onShow();
		press(state, 'DOWN');
		expect(focusOf(state).item.id).toBe('season-2');
		press(state, 'DOWN');
		expect(focusOf(state).item).toMatchObject({id: 's1-2-2', name: '2. Part 2', sub: '40 min', seen: false});
		press(state, 'UP');
		expect(press(state, 'LEFT')).toBeNull();
		expect(openIds(state)).toEqual(['s1-1-1', 's1-1-2']);
		press(state, 'OK');
		expect(focusOf(state).item).toMatchObject({id: 's1-1-1', seen: true});
		expect(press(state, 'OK')).toMatchObject({type: 'play', resume: false, movie: {id: 's1-1-1'}});
	});

	test('after the player the season and the episode stay, and the button names the new episode', () => {
		const state = onShow();
		press(state, 'DOWN DOWN OK');
		const episodes = EPISODES.map((entry) => (entry.id === 's1-2-2' ? episode('s1', 2, 2, WATCHED) : entry));
		changeLibrary(state, {details: detailsWith('s1-2-3', episodes)});
		expect(focusOf(state).item).toMatchObject({id: 's1-2-2', seen: true});
		changeLibrary(state, {details: detailsWith('s1-1-1', episodes)});
		expect(openIds(state)).toEqual(['s1-2-1', 's1-2-2', 's1-2-3']);
		expect(focusOf(state).item.id).toBe('s1-2-2');
		expect(rowsOf(state)[0].items[0].title).toBe('Play season 1, episode 1');
	});

	test('before the episodes are there, Play asks for them again', () => {
		const state = onShow({details: {}});
		expect(focusOf(state).item.title).toBe('Play');
		expect(press(state, 'OK')).toEqual({type: 'title', id: 's1'});
		expect(state.message).toBe('The episodes are not loaded yet');
	});

	test('new user data changes the episode, the button and the show', () => {
		const state = onShow();
		setUserData(state, 's1-2-2', {PlaybackPositionTicks: 0, Played: true});
		expect(focusOf(state).item.title).toBe('Play season 2, episode 3');
		setUserData(state, 's1-2-3', {PlaybackPositionTicks: 20 * MIN * 10000});
		expect(focusOf(state).item.title).toBe('Continue season 2, episode 3');
		press(state, 'DOWN DOWN');
		expect(rowsOf(state)[2].items.map((item) => [item.seen, item.pos])).toEqual([[true, 0], [true, 0], [false, 50]]);
		setUserData(state, 's1', {UnplayedItemCount: 1});
		expect(movieById(state, 's1').unplayed).toBe(1);
	});

	test('a move to another season leaves the other rows as they are', () => {
		const state = onShow();
		const before = rowsOf(state);
		press(state, 'DOWN LEFT');
		expect(rowsOf(state).map((entry, i) => entry === before[i])).toEqual([true, true, false, true, true]);
	});
});

describe('search', () => {
	const ACTORS = [{id: 'p1', name: 'Zoe Bravo', count: 1}, {id: 'p2', name: 'Bruno Ganz', count: 1}, {id: 'p3', name: 'Brad Pitt', count: 3}];
	const TITLES = [movie('t1', 'Brave'), movie('t2', 'Live and Let Die'), movie('t3', 'Übel & Gefährlich'), movie('t4', 'Straße 7'), movie('t5', 'The Brave One')];
	const PROGRAMMES = {
		c1: [program('Es folgt: Brave', -10, 30), program('Brave', 60, 120), program('Over Brave', -60, -10)],
		c3: [program('Brave', -10, 100), program('Bravissimo', 500, 560)]
	};
	const searching = (typed, extra) => {
		const state = stateWith({movies: TITLES, shows: SHOWS, anime: ANIME, actors: ACTORS, programs: PROGRAMMES, ...extra});
		press(state, `0 ${typed}`);
		return state;
	};
	const found = (state) => rowsOf(state).slice(1).map(({title, items}) => [title, items.map((item) => item.id).join(' ')]);
	const titlesFor = (typed) => rowsOf(searching(typed)).filter((entry) => entry.kind === 'poster').flatMap((entry) => entry.items.map((item) => item.id));

	test('it starts empty on the keys, digits type from everywhere and 1 deletes', () => {
		const state = searching('1');
		expect(top(state).text).toBe('');
		expect(focusOf(state)).toMatchObject({row: 0, column: 0, item: {id: '1'}});
		expect(press(state, 'DOWN')).toBeNull();
		expect(focusOf(state).row).toBe(0);
		press(state, 'RIGHT OK 7');
		expect(top(state).text).toBe('27');
		press(state, 'DOWN 2');
		expect(top(state).text).toBe('272');
		expect(focusOf(state)).toMatchObject({row: 0, item: {id: '2'}});
		press(state, 'LEFT OK');
		expect(top(state).text).toBe('27');
		press(state, Array.from({length: 30}, () => '9').join(' '));
		expect(top(state).text).toHaveLength(18);
	});

	test('the digits match from the start of a word on, over spaces and accents', () => {
		expect(titlesFor('2 7 2 8 3')).toEqual(['t1', 't5']);
		expect(titlesFor('7 2 8 3')).toEqual([]);
		expect(titlesFor('5 4 8')).toEqual(['t2']);
		expect(titlesFor('2 6 3 5 3 8')).toEqual(['t2']);
		expect(titlesFor('8 2 3 5 4 3 3')).toEqual(['t3']);
		expect(titlesFor('7 8 7 2 7 7 3 7')).toEqual(['t4']);
		const names = searching('5 2 3 7 5 3', {actors: [{id: 'p1', name: 'Lærke Bo', count: 1}, {id: 'p2', name: 'Søren Đo', count: 1}]});
		expect(found(names)).toEqual([['People', 'p1']]);
		press(names, '1 1 1 1 1 1 7 6 7 3 6 3 6');
		expect(found(names)).toEqual([['People', 'p2']]);
	});

	test('the rows hold titles, people and programmes, the first word before later ones', () => {
		const state = searching('2 7 2');
		expect(found(state)).toEqual([
			['Movies, shows and anime', 't1 s1 t5'],
			['People', 'p3 p1'],
			['TV programmes', 'Brave@-10 Bravissimo@500']
		]);
		expect(rowsOf(state)[2].items.map((item) => item.role)).toEqual(['3 titles', '1 title']);
		expect(rowsOf(state)[3].items.map((item) => [item.when, item.channel.Id])).toEqual([['On now', 'c3'], ['Tomorrow 04:54', 'c3']]);
	});

	test('each row has its limit', () => {
		const many = Array.from({length: 30}, (_, i) => i);
		const state = searching('2 7', {
			movies: many.map((i) => movie(`x${i}`, `Brave ${i}`)), actors: many.map((i) => ({id: `p${i}`, name: 'Brad', count: 1})),
			programs: {c1: many.map((i) => program(`Brave ${i}`, i, i + 1))}
		});
		expect(rowsOf(state).slice(1).map((entry) => entry.items.length)).toEqual([14, 1, 8, 10]);
	});

	test('OK opens a title or a person, and RETURN comes back to the same card', () => {
		const state = searching('2 7 2 DOWN DOWN RIGHT');
		expect(press(state, 'OK')).toEqual({type: 'person', id: 'p1'});
		expect(sectionOf(state)).toBe('search');
		expect(viewsOf(state).names).toEqual([]);
		press(state, 'CHDN RETURN');
		expect(state.page).toBe('search');
		expect(top(state).text).toBe('272');
		expect(focusOf(state).item.id).toBe('p1');
		press(state, 'UP UP');
		expect(focusOf(state).item.id).toBe('1');
	});

	test('OK watches a running programme and shows a later one in the guide', () => {
		const state = searching('2 7 2 DOWN DOWN DOWN');
		expect(press(state, 'OK')).toEqual({type: 'channel', channel: CHANNELS[2], lineup: [CHANNELS[0], CHANNELS[2]]});
		expect(press(state, 'RIGHT OK')).toBeNull();
		expect(state.page).toBe('live');
		expect(selectedChannel(state).Id).toBe('c3');
		expect(selectedCell(state).program.id).toBe('Bravissimo@500');
	});

	test('a list or a guide that arrives keeps the focused card', () => {
		const state = searching('2 7 2 DOWN', {shows: null, anime: null, movies: null});
		expect(focusOf(state).item.id).toBe('p3');
		press(state, 'RIGHT');
		changeLibrary(state, {movies: TITLES, actors: [...ACTORS, {id: 'p4', name: 'Brady', count: 9}]});
		expect(focusOf(state)).toMatchObject({row: 2, column: 2, item: {id: 'p1'}});
		press(state, 'DOWN RIGHT');
		state.now += 101 * MIN;
		changeGuide(state);
		expect(focusOf(state)).toMatchObject({column: 1, item: {id: 'Bravissimo@500'}});
	});
});

describe('the follow list', () => {
	const team = {v: 'A', sp: 'Handball', k: 'team', p: 3};

	test('a new level moves the entry to the end and never doubles it', () => {
		const snooker = {v: 'Snooker', sp: 'Snooker', k: 'sport', p: 2};
		expect(setFollow([team, snooker], {v: 'A', sp: 'Handball', k: 'team'}, 1)).toEqual([snooker, {...team, p: 1}]);
		expect(removeFollow([team, snooker], {...team, p: 1})).toEqual([snooker]);
		expect(removeFollow([team], {...team, sp: 'Football'})).toEqual([team]);
	});

	test('in one level a team comes before a competition and that before a sport, then the order of the list', () => {
		const follow = [
			{v: 'Snooker', sp: 'Snooker', k: 'sport', p: 2}, {v: 'NFL', sp: 'American football', lg: 'NFL', k: 'league', p: 2},
			{v: 'Handball', sp: 'Handball', k: 'sport', p: 2}, {v: 'FC Arsenal', sp: 'Football', k: 'team', p: 2}
		];
		const programs = {...EVENTS, e1: [event('Live Snooker: Cup', -20, 100)]};
		expect(titles(findEvents(EVENT_CHANNELS, programs, follow, NOW).on)).toEqual([
			'Crystal Palace – FC Arsenal', 'G – H', 'Snooker Cup', 'A – B'
		]);
	});

	test('the next event of an entry is the live one, then one on TV, then the first that comes', () => {
		const state = withEvents();
		expect(nextEventOf(state, team).title).toBe('A – B');
		expect(nextEventOf(state, {v: 'Snooker', sp: 'Snooker', k: 'sport'}).title).toBe('Snooker Open');
		expect(nextEventOf(state, {v: 'NHL', sp: 'Ice hockey', k: 'league'}).title).toBe('I – J');
		expect(nextEventOf(state, {v: 'Darts', sp: 'Darts', k: 'sport'})).toBeNull();
	});

	test('several events that start together are one notice with the best one', () => {
		const follow = [{v: 'Tennis', sp: 'Tennis', k: 'sport', p: 3}, {v: 'I', sp: 'Ice hockey', k: 'team', p: 3}];
		const programs = {e0: [event('Live Tennis: E - F', 5, 60)], e1: [event('Live NHL: I @ J', 5, 90)]};
		const state = createState({now: NOW, channels: EVENT_CHANNELS, programs, follow});
		expect(dueNotice(state)).toBeNull();
		state.now += 6 * MIN;
		expect(dueNotice(state)).toMatchObject({event: {title: 'I – J'}, more: 1, until: NOW + 6 * MIN + 10000});
		expect(noticeText(state)).toBe('I has started, and 1 more');
		changeGuide(state, {programs: {...programs}});
		expect(dueNotice(state)).toBeNull();
	});

	const noticesOf = (list, follow = [{v: 'Snooker', sp: 'Snooker', k: 'sport', p: 3}]) => {
		const state = createState({now: NOW, channels: EVENT_CHANNELS, programs: {e0: list}, settings: {fastFollow: follow}});
		const seen = [];
		for (let min = 0; min <= 27 * 60; min++) {
			state.now = NOW + min * MIN;
			if (dueNotice(state)) seen.push(min);
		}
		return seen;
	};
	const cup = (from, to, name = 'Snooker: Cup') => event(name, from, to, {ChannelName: 'Eurosport 1'});

	const liveCup = (from, to) => cup(from, to, 'Live Snooker: Cup');

	test('a Live programme gives a notice, unless one of the same event ran in the hour before', () => {
		expect(noticesOf([liveCup(10, 60), liveCup(60, 120), liveCup(150, 200), liveCup(260, 300)])).toEqual([10, 260]);
		expect(noticesOf([liveCup(-60, 60), liveCup(60, 120)])).toEqual([]);
		expect(noticesOf([cup(10, 60), liveCup(60, 120)])).toEqual([10, 60]);
	});

	test('a Live programme that starts while a replay runs gives a notice', () => {
		const programs = {e0: [cup(-20, 120)], e1: [liveCup(10, 90)]};
		const state = createState({now: NOW, channels: EVENT_CHANNELS, programs, follow: [{v: 'Snooker', sp: 'Snooker', k: 'sport', p: 3}]});
		expect(dueNotice(state)).toBeNull();
		state.now += 11 * MIN;
		expect(dueNotice(state)).toMatchObject({event: {live: true}, more: 0});
	});

	test('a programme without Live gives one notice a day, and none after a Live one', () => {
		expect(noticesOf([cup(10, 60), cup(60, 120), cup(180, 240), cup(24 * 60 + 30, 25 * 60)])).toEqual([10, 24 * 60 + 30]);
		expect(noticesOf([liveCup(10, 60), cup(60, 120), cup(300, 360)])).toEqual([10]);
	});

	test('a broken entry is skipped', () => {
		const good = {v: 'Snooker', sp: 'Snooker', k: 'sport', p: 3};
		const state = createState({now: NOW, settings: {fastFollow: [null, {}, 'x', {...good, k: 'other'}, {...good, p: 9}, {...good, sp: undefined}, good]}});
		expect(state.follow).toEqual([good]);
	});
});
