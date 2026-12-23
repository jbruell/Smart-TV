import {actionAt, defaultFocus, focusIds, keyName, moveFocus, reconcileFocus, viewRows, wallTheme} from './hubLogic';

jest.mock('../../platform', () => ({getPlatform: () => 'tizen'}));

const entry = (id) => ({id, title: id, detail: '', action: {type: 'channel', item: {Id: id}}});
const live = (ids) => ({id: 'live', label: 'Live TV', summary: `${ids.length} live`, entries: ids.map(entry), action: {type: 'guide'}});
const jellyfin = (ids) => ({id: 'jellyfin', label: 'Jellyfin', summary: '', entries: ids.map(entry), action: {type: 'browse'}});
const youtube = {id: 'youtube', label: 'YouTube', summary: '', entries: [], action: {type: 'youtube'}};

const ROWS = [live(['live:a', 'live:b', 'live:c', 'live:all']), jellyfin(['jellyfin:x', 'jellyfin:y']), youtube];

describe('moveFocus, the key table of phase B 7.3', () => {
	it.each([
		// [focus, key, expected]
		[{row: 0, line: 0}, 'up', {row: 0, line: 0}],
		[{row: 1, line: 0}, 'up', {row: 0, line: 4}],
		[{row: 2, line: 0}, 'up', {row: 1, line: 2}],
		[{row: 0, line: 2}, 'up', {row: 0, line: 1}],
		[{row: 0, line: 1}, 'up', {row: 0, line: 0}],
		[{row: 0, line: 0}, 'down', {row: 0, line: 1}],
		[{row: 0, line: 4}, 'down', {row: 1, line: 0}],
		[{row: 1, line: 2}, 'down', {row: 2, line: 0}],
		[{row: 2, line: 0}, 'down', {row: 2, line: 0}],
		[{row: 0, line: 3}, 'right', {row: 1, line: 1}],
		[{row: 1, line: 0}, 'right', {row: 2, line: 0}],
		[{row: 2, line: 0}, 'right', {row: 0, line: 1}],
		[{row: 0, line: 0}, 'left', {row: 2, line: 0}],
		[{row: 2, line: 0}, 'left', {row: 1, line: 1}]
	])('from %j, %s goes to %j', (focus, key, expected) => {
		expect(moveFocus(ROWS, focus, key)).toEqual(expected);
	});

	it('goes from a header with no entries straight to the next header', () => {
		const rows = [live([]), jellyfin([]), youtube];
		expect(moveFocus(rows, {row: 0, line: 0}, 'down')).toEqual({row: 1, line: 0});
	});

	it('keeps focus with a single row on Left and Right', () => {
		const rows = [jellyfin(['jellyfin:x'])];
		expect(moveFocus(rows, {row: 0, line: 1}, 'left')).toEqual({row: 0, line: 1});
	});

	it('walks headers only in the shell', () => {
		const rows = viewRows(ROWS, true);
		expect(moveFocus(rows, {row: 0, line: 0}, 'down')).toEqual({row: 1, line: 0});
		expect(moveFocus(rows, {row: 1, line: 0}, 'up')).toEqual({row: 0, line: 0});
		expect(moveFocus(rows, {row: 0, line: 0}, 'left')).toEqual({row: 2, line: 0});
	});
});

describe('defaultFocus', () => {
	it('is the first live event while one runs', () => {
		expect(defaultFocus(ROWS)).toEqual({row: 0, line: 1});
	});

	it('is the first thing to continue when Live TV only has the last channel', () => {
		expect(defaultFocus([live(['live:channel:7']), jellyfin(['jellyfin:x']), youtube])).toEqual({row: 1, line: 1});
	});

	it('follows the row highlight flag when the data sets one', () => {
		const row = {...live(['live:a']), highlight: false};
		expect(defaultFocus([row, jellyfin([]), youtube])).toEqual({row: 0, line: 0});
	});

	it('is the Live TV header with nothing to start, and the first header without Live TV', () => {
		expect(defaultFocus([live([]), jellyfin([]), youtube])).toEqual({row: 0, line: 0});
		expect(defaultFocus([jellyfin([])])).toEqual({row: 0, line: 0});
	});
});

describe('reconcileFocus', () => {
	it('follows the item to its new line', () => {
		const ids = focusIds(ROWS, {row: 0, line: 2});
		const next = [live(['live:new', 'live:a', 'live:b']), ROWS[1], youtube];
		expect(reconcileFocus(next, {row: 0, line: 2}, ids)).toEqual({row: 0, line: 3});
	});

	it('clamps the line when the item is gone, and falls to the header with an empty list', () => {
		const ids = focusIds(ROWS, {row: 0, line: 4});
		expect(reconcileFocus([live(['live:z']), ROWS[1], youtube], {row: 0, line: 4}, ids)).toEqual({row: 0, line: 1});
		expect(reconcileFocus([live([]), ROWS[1], youtube], {row: 0, line: 4}, ids)).toEqual({row: 0, line: 0});
	});

	it('follows the row when a row before it disappears', () => {
		const ids = focusIds(ROWS, {row: 1, line: 1});
		expect(reconcileFocus([ROWS[1], youtube], {row: 1, line: 1}, ids)).toEqual({row: 0, line: 1});
	});
});

describe('actionAt', () => {
	it('is the row action on a header and the entry action on a line', () => {
		expect(actionAt(ROWS, {row: 2, line: 0})).toEqual({type: 'youtube'});
		expect(actionAt(ROWS, {row: 1, line: 2})).toEqual(ROWS[1].entries[1].action);
	});
});

describe('wallTheme', () => {
	const at = (h) => new Date(2026, 11, 18, h, 30);
	it('is dark from 19 h to 7 h on auto and follows a manual choice', () => {
		expect(wallTheme('auto', at(18))).toBe('light');
		expect(wallTheme('auto', at(19))).toBe('dark');
		expect(wallTheme('auto', at(6))).toBe('dark');
		expect(wallTheme('auto', at(7))).toBe('light');
		expect(wallTheme('dark', at(12))).toBe('dark');
		expect(wallTheme('light', at(23))).toBe('light');
	});
});

describe('keyName', () => {
	it.each([
		[13, 'ok'], [38, 'up'], [40, 'down'], [37, 'left'], [39, 'right'],
		[48, 'digit'], [52, 'digit'], [57, 'digit'],
		[10009, 'back'], [10182, 'exit'], [458, 'guide'],
		[403, null], [447, null], [415, null]
	])('reads key %i as %s', (keyCode, name) => {
		expect(keyName({keyCode})).toBe(name);
	});
});
