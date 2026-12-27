import {
	FOLLOW, boardOf, cellsOf, changeGuide, changeLibrary, createState, eventFocus, findEvents, focusOf, jumps, key, lineups, movieRows,
	parseMovie, parseProgram, rowsOf, selectedCell, selectedChannel, setPerson, setUserData, tintOf, top, viewsOf, windowFrom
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
const withEvents = (extra) => createState({now: NOW, channels: EVENT_CHANNELS, programs: EVENTS, ...extra});
const titles = (events) => events.map((entry) => entry.title);
const tileOf = (state) => boardOf(state).tiles[eventFocus(state)].event.title;

describe('now', () => {
	test('followed events come first, then followed replays or live, then the other live sport', () => {
		const {on, later} = findEvents(EVENT_CHANNELS, EVENTS, FOLLOW, NOW);
		expect(titles(on)).toEqual(['Crystal Palace – FC Arsenal', 'G – H', 'Snooker Open', 'A – B']);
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
		expect(tileOf(state)).toBe('A – B');
		press(state, 'RIGHT');
		expect(tileOf(state)).toBe('Snooker Open');
		press(state, 'RIGHT');
		expect(tileOf(state)).toBe('C – D');
		press(state, 'UP');
		expect(tileOf(state)).toBe('E – F');
		press(state, 'DOWN DOWN DOWN');
		expect(tileOf(state)).toBe('C – D');
		press(state, 'LEFT');
		expect(tileOf(state)).toBe('Crystal Palace – FC Arsenal');
	});

	test('CH walks the sports of the board, and a sport that ends gives All sports', () => {
		const state = withEvents();
		expect(viewsOf(state).names).toEqual(['All sports', 'Football', 'American football', 'Snooker', 'Handball', 'Tennis', 'Basketball']);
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

	test('OK without a programme now names the channel', () => {
		const state = onLive();
		press(state, 'CHUP DOWN');
		expect(press(state, 'OK')).toBeNull();
		expect(state.message).toBe('No programme on Channel c4');
	});

	test('CH changes the bouquet and starts at its first channel and now', () => {
		const state = onLive();
		press(state, 'RIGHT CHUP');
		expect(state.live).toMatchObject({group: 2, channel: 0, at: 0});
		press(state, 'CHDN');
		expect(state.live.group).toBe(0);
	});
});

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

	test('BLUE and 0 name the page of the full app, and the second press the other one', () => {
		const state = stateWith();
		expect(key(state, 'BLUE')).toEqual({type: 'menu', name: 'TV Shows'});
		expect(key(state, 'BLUE')).toEqual({type: 'menu', name: 'Anime'});
		expect(key(state, '0')).toEqual({type: 'menu', name: 'Search'});
		expect(key(state, '0')).toEqual({type: 'menu', name: 'Settings'});
	});

	test('RETURN takes a waiting page back and does nothing else', () => {
		const state = stateWith();
		press(state, 'BLUE RETURN');
		expect(state).toMatchObject({asked: '', message: '', page: 'now'});
		expect(key(state, 'BLUE')).toEqual({type: 'menu', name: 'TV Shows'});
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
		expect(state.filter.genre).toBe('All');
		press(state, 'OK DOWN OK');
		expect(state).toMatchObject({choice: null, filter: {genre: 'Action'}});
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
		state.filter = {genre: 'Action', sort: 'A to Z', show: 'Watched'};
		changeLibrary(state, {movies: MOVIES.map((entry) => ({...entry, played: false}))});
		expect(ids(state)).toEqual([]);
		expect(focusOf(state).item.id).toBe('genre');
	});

	test('1 takes the next order, and a digit jumps to its letters', () => {
		const state = inAll({onePoster: false});
		press(state, '1');
		expect(state.filter.sort).toBe('Newest');
		expect(focusOf(state).item.id).toBe('m2');
		press(state, '1 1');
		expect(state.filter.sort).toBe('A to Z');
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
		state.filter = {...state.filter, show: 'Watched'};
		expect(ids(state)).toEqual(['m5', 'm1']);
		expect(ids(inAll({boxes, onePoster: false}))).toEqual(['m5', 'm1', 'm2', 'm3', 'm4']);
	});

	test('Genres opens a genre, and RETURN comes back to it with all genres again', () => {
		const movies = [...MOVIES, movie('m6', 'Drum', {Genres: ['drama']})];
		const state = inMovies({movies});
		press(state, 'CHDN CHDN');
		expect(rowsOf(state)[0].items.map((item) => [item.id, item.count])).toEqual([['Action', 3], ['Drama', 1]]);
		press(state, 'RIGHT OK');
		expect(state).toMatchObject({page: 'all', filter: {genre: 'Drama'}});
		expect(focusOf(state).item.id).toBe('m6');
		press(state, 'RETURN');
		expect(state).toMatchObject({page: 'genres', filter: {genre: 'All'}});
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

	test('the settings decide whether it asks, closes or stays', () => {
		expect(press(stateWith({closeOnBack: true}), 'RETURN')).toEqual({type: 'exit'});
		const stays = stateWith({closeOnBack: false});
		expect(press(stays, 'RETURN RETURN')).toBeNull();
	});

	test.each(['EXIT', 'GUIDE'])('%s goes to Live TV from every page', (name) => {
		for (const way of ['RED', 'YELLOW', 'YELLOW OK', 'YELLOW CHDN UP OK']) {
			const state = stateWith();
			press(state, `${way} ${name}`);
			expect(state).toMatchObject({page: 'live', choice: null});
		}
	});
});
