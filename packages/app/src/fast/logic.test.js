import {
	cellsOf, changeGuide, changeLibrary, createState, focusOf, key, lineups, movieRows, parseMovie, parseProgram, rowsOf, selectedCell, setPerson,
	setUserData, tintOf, top, windowFrom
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
	press(state, 'LEFT LEFT DOWN OK');
	return state;
};
const row = (state) => rowsOf(state)[focusOf(state).row];
const goToRow = (state, title) => {
	while (row(state).title !== title) press(state, 'DOWN');
};

describe('programmes', () => {
	test('a sport title with Live is live, an announcement of it is not', () => {
		const sport = {Genres: ['Sport']};
		expect(program('Live PL: Crystal Palace - FC Arsenal, 17. Spieltag', 0, 60, sport)).toMatchObject({
			live: true, sport: 'Football', title: 'Crystal Palace – FC Arsenal', league: 'Premier League', info: '17. Spieltag'
		});
		expect(program('Es folgt: Live Darts', 0, 60, sport).live).toBe(false);
		expect(program('NFL LIVE', 0, 60)).toMatchObject({live: true, sport: 'American football'});
		expect(program('Tagesschau', 0, 15, {Genres: ['News']})).toMatchObject({live: false, sport: null, title: 'Tagesschau'});
	});

	test('the bouquets start with On now, and channels without a guide come last', () => {
		const names = lineups(CHANNELS, PROGRAMS, NOW).map(({name, channels}) => [name, channels.map((entry) => entry.Id).join(' ')]);
		expect(names).toEqual([['On now', 'c2 c3'], ['Deutschland', 'c2'], ['Sport', 'c3 c4 c1']]);
	});

	test('a gap in the guide is a cell of its own', () => {
		const cells = cellsOf(stateWith(), CHANNELS[2]);
		expect(cells.map((cell) => cell.program?.title)).toEqual(['Game', undefined, 'Tomorrow', undefined]);
	});
});

describe('Live TV keys', () => {
	test('RIGHT and LEFT walk the programmes, and LEFT on the current one goes to the bouquets', () => {
		const state = stateWith();
		press(state, 'RIGHT');
		expect(selectedCell(state).program.title).toBe('Film');
		press(state, 'LEFT');
		expect(selectedCell(state).program.title).toBe('News');
		press(state, 'LEFT');
		expect(state.live.zone).toBe('groups');
	});

	test('a time jump moves the window, and DOWN returns to the channels', () => {
		const state = stateWith();
		press(state, 'UP RIGHT');
		expect(new Date(windowFrom(state)).getHours()).toBe(21);
		expect(selectedCell(state).program.title).toBe('Film');
		press(state, 'DOWN');
		expect(state.live.zone).toBe('grid');
	});

	test('the window shows the selected programme when RIGHT leaves it', () => {
		const state = stateWith();
		press(state, 'DOWN RIGHT RIGHT');
		expect(selectedCell(state).program.title).toBe('Tomorrow');
		expect(windowFrom(state)).toBeLessThanOrEqual(NOW + 24 * 60 * MIN);
		expect(windowFrom(state) + 180 * MIN).toBeGreaterThan(NOW + 24 * 60 * MIN);
	});

	test('OK plays the current programme with the bouquet as the lineup', () => {
		const state = stateWith();
		expect(press(state, 'DOWN OK')).toEqual({type: 'channel', channel: CHANNELS[2], lineup: [CHANNELS[1], CHANNELS[2]]});
	});

	test('OK on a later programme only tells when it starts', () => {
		const state = stateWith();
		expect(press(state, 'RIGHT OK')).toBeNull();
		expect(state.message).toBe('Starts today at 21:00');
	});
});

describe('menu', () => {
	test('it previews the pages of its own and only asks for the others', () => {
		const state = stateWith();
		press(state, 'LEFT LEFT');
		expect(state.menu).toBe(true);
		press(state, 'DOWN');
		expect(state.page).toBe('movies');
		expect(press(state, 'DOWN')).toBeNull();
		expect(press(state, 'OK')).toEqual({type: 'menu', name: 'TV Shows'});
		press(state, 'RETURN');
		expect(state.menu).toBe(false);
	});

	test('Movies stays closed until the movies are loaded', () => {
		const state = stateWith({movies: []});
		press(state, 'LEFT LEFT DOWN OK');
		expect(state).toMatchObject({menu: true, message: 'The movies are not loaded yet'});
	});
});

describe('movies', () => {
	test('the rows come in a fixed order and hold what their titles say', () => {
		const rows = movieRows(MOVIES, BOXES);
		expect(rows.map(({title, items}) => [title, items.map((item) => item.id).join(' ')])).toEqual([
			['Continue', 'm4'],
			['New, not watched', 'm2 m3 m4'],
			['Next in a collection you started', 'm2'],
			['All movies and genres', 'All movies Action'],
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

	test('A to Z ignores the article, and a digit jumps to its letters', () => {
		const state = inMovies();
		goToRow(state, 'All movies and genres');
		press(state, 'OK');
		expect(state.page).toBe('all');
		expect(rowsOf(state)[0].items.map((item) => item.title)).toEqual(['A to Z', 'Newest', 'Best rated', 'Not watched']);
		expect(rowsOf(state)[1].items.map((item) => item.id)).toEqual(['m5', 'm1', 'm2', 'm3', 'm4']);
		press(state, '6');
		expect(focusOf(state).item.id).toBe('m1');
		press(state, '4');
		expect(focusOf(state).item.id).toBe('m1');
	});

	test('the chips sort the list', () => {
		const state = inMovies();
		goToRow(state, 'All movies and genres');
		press(state, 'OK RIGHT RIGHT');
		expect(rowsOf(state)[1].items[0].id).toBe('m3');
		press(state, 'RIGHT');
		expect(rowsOf(state)[1].items.map((item) => item.id)).toEqual(['m2', 'm3', 'm4']);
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
		const state = stateWith();
		press(state, 'LEFT DOWN DOWN OK DOWN DOWN');
		expect(state.live).toMatchObject({group: 2, channel: 2});
		changeGuide(state, {channels: CHANNELS.slice(1, 3), programs: PROGRAMS});
		expect(state.live).toMatchObject({group: 2, channel: 0});
		changeGuide(state, {channels: CHANNELS.slice(1, 2), programs: PROGRAMS});
		expect(state.live).toMatchObject({group: 1, channel: 0});
		changeGuide(state, {channels: [], programs: {}});
		expect(state.live).toMatchObject({group: 0, channel: 0});
		press(state, 'LEFT');
		expect(state.menu).toBe(true);
	});

	test('the focus moves to the last channel that is still on', () => {
		const state = stateWith();
		press(state, 'DOWN');
		state.now += 121 * MIN;
		changeGuide(state);
		expect(selectedCell(state).program.title).toBe('Film');
	});
});

describe('leaving', () => {
	test('a second RETURN within three seconds closes the app', () => {
		const state = stateWith();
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
		const state = inMovies();
		press(state, `OK ${name}`);
		expect(state).toMatchObject({page: 'live', menu: false});
		expect(top(state).type).toBe('live');
		press(state, `LEFT LEFT ${name}`);
		expect(state.menu).toBe(false);
	});
});
