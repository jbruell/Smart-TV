// The TV hub's key and focus rules (phase B section 7), pure so every cell of the key table is
// testable without a screen. A focus is {row, line}: line 0 is the row's header, 1 to 4 its entries.

import {KEYS, isBackKey, isExitKey} from '../../utils/keys';

export const HOLD_MS = 600;
export const IDLE_MS = 60000;
export const FREEZE_MS = 10000;
export const ROTATE_MS = 10 * 60000;
export const MAX_LINES = 4;

export const linesOf = (row) => (row && row.entries ? row.entries.slice(0, MAX_LINES) : []);

// The shell shows the row names only, so no cached title reaches whoever stands at the TV.
export const viewRows = (rows, shell) => (shell ? (rows || []).map((row) => ({...row, entries: []})) : (rows || []));

// A running event, as opposed to the last channel watched that fills the row when none runs. The
// row's own `highlight` wins, else an entry that is not the last-channel fallback counts.
const liveEventsRun = (row) => {
	if (typeof row.highlight === 'boolean') return row.highlight;
	return linesOf(row).some((entry) => String(entry.id).indexOf('live:channel:') !== 0);
};

// First Live TV entry while an event runs, else the first thing to continue, else the Live TV header.
export const defaultFocus = (rows) => {
	const live = rows.findIndex((row) => row.id === 'live');
	if (live >= 0 && linesOf(rows[live]).length && liveEventsRun(rows[live])) return {row: live, line: 1};
	const jellyfin = rows.findIndex((row) => row.id === 'jellyfin');
	if (jellyfin >= 0 && linesOf(rows[jellyfin]).length) return {row: jellyfin, line: 1};
	return {row: Math.max(0, live), line: 0};
};

// The account and session the rows belong to (useTVHubData tags every row). Rows of another
// scope never wait behind the list freeze, and a focus remembered for another scope is dropped.
export const scopeOf = (rows) => (rows && rows[0] ? rows[0].scope : undefined);

// The ids under a focus, so it survives new data.
export const focusIds = (rows, focus) => {
	const row = rows[focus.row];
	const entry = focus.line > 0 ? linesOf(row)[focus.line - 1] : null;
	return {rowId: row ? row.id : null, entryId: entry ? entry.id : null};
};

// The same item where it still exists, else the same line clamped to the list, else the header.
export const reconcileFocus = (rows, focus, ids) => {
	if (!rows.length) return {row: 0, line: 0};
	let row = ids && ids.rowId ? rows.findIndex((r) => r.id === ids.rowId) : -1;
	if (row < 0) row = Math.min(focus.row, rows.length - 1);
	if (focus.line === 0) return {row, line: 0};
	const lines = linesOf(rows[row]);
	const same = ids && ids.entryId ? lines.findIndex((entry) => entry.id === ids.entryId) : -1;
	return {row, line: same >= 0 ? same + 1 : Math.min(focus.line, lines.length)};
};

// Up and Down walk the lines and never wrap. Left and Right change rows in a ring and land on
// the first entry, else the header.
export const moveFocus = (rows, focus, dir) => {
	const n = rows.length;
	if (!n) return focus;
	const {row, line} = focus;
	const count = linesOf(rows[row]).length;
	if (dir === 'up') {
		if (line > 0) return {row, line: line - 1};
		return row === 0 ? focus : {row: row - 1, line: linesOf(rows[row - 1]).length};
	}
	if (dir === 'down') {
		if (line < count) return {row, line: line + 1};
		return row === n - 1 ? focus : {row: row + 1, line: 0};
	}
	if (n < 2) return focus;
	const next = (row + (dir === 'left' ? -1 : 1) + n) % n;
	return {row: next, line: linesOf(rows[next]).length ? 1 : 0};
};

// The action OK starts on a focus, or null.
export const actionAt = (rows, focus) => {
	const row = rows[focus.row];
	if (!row) return null;
	if (focus.line === 0) return row.action || null;
	const entry = linesOf(row)[focus.line - 1];
	return (entry && entry.action) || null;
};

// Auto is dark from 19 h to 7 h, the launcher's rule.
export const wallTheme = (setting, date) => {
	if (setting === 'light' || setting === 'dark') return setting;
	const hour = date.getHours();
	return hour >= 19 || hour < 7 ? 'dark' : 'light';
};

const ARROWS = {[KEYS.UP]: 'up', [KEYS.DOWN]: 'down', [KEYS.LEFT]: 'left', [KEYS.RIGHT]: 'right'};

// The keys the hub owns, by name, or null for a key it leaves to the app (Home, volume, colours,
// transport and the rest).
export const keyName = (e) => {
	const code = e.keyCode || e.which;
	if (code === KEYS.ENTER) return 'ok';
	if (ARROWS[code]) return ARROWS[code];
	if (code >= KEYS.NUM_0 && code <= KEYS.NUM_9) return 'digit';
	if (isExitKey(e)) return 'exit';
	if (KEYS.GUIDE !== undefined && code === KEYS.GUIDE) return 'guide';
	if (isBackKey(e)) return 'back';
	return null;
};

export const digitOf = (e) => (e.keyCode || e.which) - KEYS.NUM_0;
