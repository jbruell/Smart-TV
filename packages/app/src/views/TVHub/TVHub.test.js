import {act, render} from '@testing-library/react';

import TVHub from './TVHub';
import {remote} from './okPress';
import {keepScreenOn} from '../../services/video';

// The CLI ships a second copy of React, so the components' JSX goes through the copy under test.
jest.mock('react/jsx-dev-runtime', () => {
	const React = require('react');
	return {
		Fragment: React.Fragment,
		jsxDEV: (type, {children, ...props}, key, isStaticChildren) => {
			const config = key === undefined ? props : {...props, key};
			if (children === undefined) return React.createElement(type, config);
			return isStaticChildren ? React.createElement(type, config, ...children) : React.createElement(type, config, children);
		}
	};
});
jest.mock('../../platform', () => ({getPlatform: () => 'tizen'}));
jest.mock('../../services/video', () => ({initVideo: () => Promise.resolve(), keepScreenOn: jest.fn()}));

const K = {OK: 13, UP: 38, DOWN: 40, LEFT: 37, RIGHT: 39, BACK: 10009, EXIT: 10182, GUIDE: 458, RED: 403};

const entry = (id, title) => ({id, title, detail: '12 min left', action: {type: 'resume', item: {Id: id}}});
const ROWS = [
	{id: 'live', label: 'Live TV', summary: '2 live', action: {type: 'guide'}, entries: [
		{id: 'live:konf', title: 'Konferenz', detail: '80 min left', action: {type: 'channel', item: {Id: 'c1'}, lineup: []}},
		{id: 'live:b', title: 'Bayern – Arsenal', detail: '60 min left', action: {type: 'channel', item: {Id: 'c2'}, lineup: []}}
	]},
	{id: 'jellyfin', label: 'Jellyfin', summary: 'Severance · 23 min left', action: {type: 'browse'}, entries: [
		entry('jellyfin:s', 'Severance'), entry('jellyfin:h', 'Slow Horses'), entry('jellyfin:d', 'Dune: Part Two'), {id: 'jellyfin:all', title: 'All in Jellyfin', detail: '', action: {type: 'browse'}}
	]},
	{id: 'youtube', label: 'YouTube', summary: '', entries: [], action: {type: 'youtube'}}
];

let handler;
let hubProps;
let view;

const registerKeyHandler = jest.fn();

const draw = (over = {}) => {
	hubProps = {
		active: true,
		settings: {hubGallery: false, hubWall: 'light', hubSimpleTransition: false},
		updateSetting: jest.fn(),
		rows: ROWS,
		onAction: jest.fn(),
		shell: false,
		leaving: false,
		error: null,
		registerKeyHandler,
		notice: null,
		...over
	};
	view = render(<TVHub {...hubProps} />);
	return view;
};
const redraw = (over) => {
	hubProps = {...hubProps, ...over};
	view.rerender(<TVHub {...hubProps} />);
};

const send = (type, keyCode) => {
	let consumed;
	act(() => { consumed = handler({type, keyCode}); });
	return consumed;
};
const press = (keyCode) => {
	const down = send('keydown', keyCode);
	send('keyup', keyCode);
	return down;
};
const hold = () => {
	send('keydown', K.OK);
	act(() => { jest.advanceTimersByTime(600); });
	send('keyup', K.OK);
};
const wait = (ms) => act(() => { jest.advanceTimersByTime(ms); });
// Lets the platform module's load promise settle.
const flush = () => act(() => Promise.resolve());

const hub = () => document.querySelector('[data-mode]');
const mode = () => hub().getAttribute('data-mode');
const open = () => document.querySelector('[data-open]').getAttribute('data-row');
const focused = () => {
	const line = document.querySelector('[data-focused]');
	return line ? line.getAttribute('data-entry') : 'header';
};

beforeEach(() => {
	jest.useFakeTimers();
	jest.setSystemTime(new Date(2026, 11, 16, 21, 34));
	remote.keyupSeen = true;
	handler = null;
	// resetMocks clears implementations before each test.
	registerKeyHandler.mockImplementation((fn) => { handler = fn; });
});

afterEach(() => {
	view.unmount();
	jest.useRealTimers();
});

describe('TVHub key registration', () => {
	it('registers in the commit that activates it and drops the handler in the one that deactivates it', () => {
		draw({active: false});
		expect(registerKeyHandler).not.toHaveBeenCalled();
		redraw({active: true});
		expect(typeof handler).toBe('function');
		redraw({active: false});
		expect(registerKeyHandler).toHaveBeenLastCalledWith(null);
		redraw({active: true});
		view.unmount();
		expect(registerKeyHandler).toHaveBeenLastCalledWith(null);
		view = render(<div />);
	});

	it('leaves keys it does not own to the app', () => {
		draw();
		expect(press(K.RED)).toBe(false);
		expect(press(K.DOWN)).toBe(true);
	});
});

describe('TVHub menu', () => {
	it('opens with the first live event in focus and shows the clock and date', () => {
		draw();
		expect(mode()).toBe('menu');
		expect(open()).toBe('live');
		expect(focused()).toBe('live:konf');
		expect(document.body.textContent).toContain('21:34');
		expect(document.body.textContent.toUpperCase()).toContain('WEDNESDAY');
	});

	it('walks lines with Up and Down and rows with Left and Right', () => {
		draw();
		press(K.DOWN);
		expect(focused()).toBe('live:b');
		press(K.DOWN);
		expect(open()).toBe('jellyfin');
		expect(focused()).toBe('header');
		press(K.UP);
		expect(open()).toBe('live');
		expect(focused()).toBe('live:b');
		press(K.LEFT);
		expect(open()).toBe('youtube');
		press(K.RIGHT);
		expect(open()).toBe('live');
		expect(focused()).toBe('live:konf');
	});

	it('starts the focused line on OK and the header action on the header', () => {
		draw();
		press(K.OK);
		expect(hubProps.onAction).toHaveBeenLastCalledWith(ROWS[0].entries[0].action);
		press(K.UP);
		press(K.OK);
		expect(hubProps.onAction).toHaveBeenLastCalledWith({type: 'guide'});
	});

	it('starts line n of the open row with a digit and ignores a digit past the list', () => {
		draw();
		press(K.RIGHT);
		press(48 + 4);
		expect(hubProps.onAction).toHaveBeenLastCalledWith({type: 'browse'});
		expect(focused()).toBe('jellyfin:all');
		hubProps.onAction.mockClear();
		press(K.LEFT);
		press(48 + 3);
		press(48 + 5);
		press(48);
		expect(hubProps.onAction).not.toHaveBeenCalled();
	});

	it('goes back to the header, then to the gallery only with gallery mode on', () => {
		draw();
		press(K.BACK);
		expect(focused()).toBe('header');
		press(K.BACK);
		expect(mode()).toBe('menu');
		redraw({settings: {...hubProps.settings, hubGallery: true}});
		press(K.BACK);
		expect(mode()).toBe('gallery');
	});

	it('goes to the gallery on Exit with gallery mode on and opens the guide on Guide', () => {
		draw({settings: {hubGallery: true, hubWall: 'light'}});
		press(K.UP);
		expect(mode()).toBe('menu');
		press(K.GUIDE);
		expect(hubProps.onAction).toHaveBeenLastCalledWith({type: 'guide'});
		press(K.EXIT);
		expect(mode()).toBe('gallery');
	});

	it('turns gallery mode on with a held OK and starts nothing', () => {
		draw();
		hold();
		expect(hubProps.updateSetting).toHaveBeenCalledWith('hubGallery', true);
		expect(hubProps.onAction).not.toHaveBeenCalled();
		expect(mode()).toBe('gallery');
	});

	it('returns to the gallery after 60 s without a key, only with gallery mode on', () => {
		draw();
		wait(61000);
		expect(mode()).toBe('menu');
		redraw({settings: {...hubProps.settings, hubGallery: true}});
		wait(30000);
		press(K.DOWN);
		wait(59000);
		expect(mode()).toBe('menu');
		wait(1100);
		expect(mode()).toBe('gallery');
	});

	it('keeps the lists still while the user navigates, then takes new data after 10 s', () => {
		draw();
		press(K.DOWN);
		const fresh = [{...ROWS[0], entries: [{...ROWS[0].entries[1]}, {id: 'live:new', title: 'Inter – Barcelona', detail: '', action: {type: 'channel'}}]}, ROWS[1], ROWS[2]];
		redraw({rows: fresh});
		expect(document.querySelector('[data-entry="live:new"]')).toBeNull();
		wait(10000);
		expect(document.querySelector('[data-entry="live:new"]')).not.toBeNull();
		expect(focused()).toBe('live:b');
	});

	it('takes data that arrives before the first key at once, with the default focus', () => {
		draw({rows: []});
		redraw({rows: ROWS});
		expect(focused()).toBe('live:konf');
	});

	it('restores the last focus when it becomes the panel again', () => {
		draw({settings: {hubGallery: true, hubWall: 'light'}});
		press(K.UP);
		press(K.RIGHT);
		press(K.DOWN);
		press(K.OK);
		redraw({leaving: true});
		redraw({active: false, leaving: false});
		redraw({active: true});
		expect(mode()).toBe('menu');
		expect(focused()).toBe('jellyfin:h');
	});
});

describe('TVHub gallery', () => {
	it('opens the menu on OK, Up or Down and turns the painting on Left and Right', () => {
		draw({settings: {hubGallery: true, hubWall: 'light'}});
		expect(mode()).toBe('gallery');
		const first = document.querySelector('[data-art]').getAttribute('data-art');
		press(K.RIGHT);
		const second = document.querySelector('[data-art]').getAttribute('data-art');
		expect(second).not.toBe(first);
		press(K.LEFT);
		expect(document.querySelector('[data-art]').getAttribute('data-art')).toBe(first);
		press(K.BACK);
		press(48 + 1);
		expect(mode()).toBe('gallery');
		expect(hubProps.onAction).not.toHaveBeenCalled();
		press(K.OK);
		expect(mode()).toBe('menu');
		expect(focused()).toBe('live:konf');
	});

	it('turns gallery mode off with a held OK', () => {
		draw({settings: {hubGallery: true, hubWall: 'light'}});
		hold();
		expect(hubProps.updateSetting).toHaveBeenCalledWith('hubGallery', false);
		expect(mode()).toBe('menu');
	});

	it('switches to the kickoff on OK while a notice shows', () => {
		const notice = {id: 'n1', title: 'Bayern – Arsenal', item: {Id: 'c2'}, lineup: [{Id: 'c2'}]};
		draw({settings: {hubGallery: true, hubWall: 'light'}, notice});
		press(K.OK);
		expect(hubProps.onAction).toHaveBeenCalledWith({type: 'kickoff', item: notice.item, lineup: notice.lineup});
		expect(mode()).toBe('gallery');
	});

	it('keeps the screen on while the gallery shows and lets go when it leaves', async () => {
		draw({settings: {hubGallery: true, hubWall: 'light'}});
		await flush();
		expect(keepScreenOn).toHaveBeenLastCalledWith(true);
		press(K.OK);
		expect(keepScreenOn).toHaveBeenLastCalledWith(false);
		press(K.EXIT);
		await flush();
		expect(keepScreenOn).toHaveBeenLastCalledWith(true);
		redraw({leaving: true});
		expect(keepScreenOn).toHaveBeenLastCalledWith(false);
		expect(keepScreenOn).toHaveBeenCalledTimes(4);
	});

	it('never holds the screen from the menu, and releases nothing it did not hold', async () => {
		draw();
		await flush();
		view.unmount();
		view = render(<div />);
		expect(keepScreenOn).not.toHaveBeenCalled();
	});
});

describe('TVHub leaving and shell', () => {
	it('ignores keys while a start is on its way and cancels on Back', () => {
		draw();
		redraw({leaving: true});
		press(K.DOWN);
		press(K.OK);
		expect(focused()).toBe('live:konf');
		expect(hubProps.onAction).not.toHaveBeenCalled();
		expect(press(K.BACK)).toBe(true);
		expect(hubProps.onAction).toHaveBeenCalledWith({type: 'cancel'});
	});

	it('shows row names only in the shell and runs the row action on OK', () => {
		const shellRows = ROWS.map((row) => (row.id === 'youtube' ? row : {...row, summary: 'Server not reachable', action: {type: 'retry'}}));
		draw({shell: true, rows: shellRows});
		expect(document.querySelector('[data-entry]')).toBeNull();
		expect(focused()).toBe('header');
		press(K.OK);
		expect(hubProps.onAction).toHaveBeenLastCalledWith({type: 'retry'});
		press(K.GUIDE);
		expect(hubProps.onAction).toHaveBeenCalledTimes(1);
		press(K.DOWN);
		press(K.DOWN);
		press(K.OK);
		expect(hubProps.onAction).toHaveBeenLastCalledWith({type: 'youtube'});
	});

	it('shows the error line and works with fewer rows', () => {
		draw({rows: [ROWS[1]], error: 'YouTube did not start'});
		expect(document.body.textContent).toContain('YouTube did not start');
		expect(open()).toBe('jellyfin');
		press(K.GUIDE);
		expect(hubProps.onAction).not.toHaveBeenCalled();
	});

	it('follows the wall setting, and auto by the hour', () => {
		draw({settings: {hubWall: 'dark'}});
		expect(hub().getAttribute('data-wall')).toBe('dark');
		redraw({settings: {hubWall: 'auto'}});
		expect(hub().getAttribute('data-wall')).toBe('dark');
		redraw({settings: {hubWall: 'light'}});
		expect(hub().getAttribute('data-wall')).toBe('light');
	});
});

describe('TVHub mode report, reset token and kept focus', () => {
	const GALLERY = {hubGallery: true, hubWall: 'light'};
	const scoped = (scope) => ROWS.map((row) => ({...row, scope}));
	const remount = (over) => {
		view.unmount();
		return draw(over);
	};

	// First in this block: no hub with a token has kept a focus yet, so this is the cold start.
	it('cold start with a token still shows the gallery', () => {
		draw({settings: GALLERY, resetToken: 'cold', rows: scoped('a#1')});
		expect(mode()).toBe('gallery');
	});

	it('reports the mode while active and null while inactive or unmounted', () => {
		const onModeChange = jest.fn();
		draw({settings: GALLERY, onModeChange});
		expect(onModeChange).toHaveBeenLastCalledWith('gallery');
		press(K.DOWN);
		expect(onModeChange).toHaveBeenLastCalledWith('menu');
		redraw({active: false});
		expect(onModeChange).toHaveBeenLastCalledWith(null);
		redraw({active: true});
		expect(onModeChange).toHaveBeenLastCalledWith('menu');
		view.unmount();
		expect(onModeChange).toHaveBeenLastCalledWith(null);
		view = render(<div />);
	});

	it('a new token on an active hub opens the menu with the default focus', () => {
		draw({settings: GALLERY, resetToken: 'r1', rows: scoped('a#1')});
		press(K.DOWN);
		press(K.RIGHT);
		press(K.DOWN);
		expect(focused()).toBe('jellyfin:h');
		redraw({resetToken: 'r2'});
		expect(mode()).toBe('menu');
		expect(focused()).toBe('live:konf');

		hold();
		expect(mode()).toBe('gallery');
		redraw({resetToken: 'r3'});
		expect(mode()).toBe('menu');
		expect(focused()).toBe('live:konf');
	});

	it('a new token while inactive opens the default focus on the return', () => {
		draw({resetToken: 'i1', rows: scoped('a#1')});
		press(K.RIGHT);
		redraw({active: false, resetToken: 'i2'});
		redraw({active: true});
		expect(focused()).toBe('live:konf');
	});

	it('a normal return keeps the focus; a new token or another scope does not', () => {
		draw({settings: GALLERY, resetToken: 'k1', rows: scoped('a#1')});
		press(K.DOWN);
		press(K.RIGHT);
		press(K.DOWN);
		expect(focused()).toBe('jellyfin:h');

		remount({settings: GALLERY, resetToken: 'k1', rows: scoped('a#1')});
		expect(mode()).toBe('menu');
		expect(focused()).toBe('jellyfin:h');

		remount({settings: GALLERY, resetToken: 'k1', rows: scoped('a#2')});
		expect(mode()).toBe('menu');
		expect(focused()).toBe('live:konf');

		press(K.RIGHT);
		remount({settings: GALLERY, resetToken: 'k2', rows: scoped('a#2')});
		expect(mode()).toBe('menu');
		expect(focused()).toBe('live:konf');
	});

	it('rows of another scope skip the list freeze', () => {
		draw({rows: scoped('a#1')});
		press(K.RIGHT);
		const other = scoped('b#2').map((row) => (row.id === 'jellyfin' ? {...row, entries: [entry('jellyfin:z', 'Other account')]} : row));
		redraw({rows: other});
		expect(document.body.textContent).not.toContain('Slow Horses');
		expect(focused()).toBe('live:konf');

		// The same scope still freezes.
		press(K.RIGHT);
		redraw({rows: other.map((row) => (row.id === 'jellyfin' ? {...row, entries: [entry('jellyfin:y', 'Newer')]} : row))});
		expect(document.body.textContent).toContain('Other account');
	});
});

describe('TVHub shell sign-in', () => {
	it('offers Sign in next to Retry, reachable with the D-pad', () => {
		const shellRows = [
			{id: 'jellyfin', label: 'Jellyfin', summary: 'Server not reachable', entries: [], action: {type: 'retry'}},
			{id: 'youtube', label: 'YouTube', summary: '', entries: [], action: {type: 'youtube'}},
			{id: 'signin', label: 'Sign in / change server', summary: '', entries: [], action: {type: 'signIn'}}
		];
		draw({shell: true, rows: shellRows});
		expect(document.body.textContent).toContain('Sign in / change server');
		expect(document.querySelector('[data-row="signin"] svg g')).not.toBeNull();
		press(K.OK);
		expect(hubProps.onAction).toHaveBeenLastCalledWith({type: 'retry'});
		press(K.DOWN);
		press(K.DOWN);
		expect(open()).toBe('signin');
		press(K.OK);
		expect(hubProps.onAction).toHaveBeenLastCalledWith({type: 'signIn'});
		press(K.RIGHT);
		expect(open()).toBe('jellyfin');
		press(K.LEFT);
		expect(open()).toBe('signin');
	});
});

// Remote sequences as the Samsung UE55NU7179 (Tizen 4) sends them: one keydown for a held OK, no
// repeats, the keyup when the button comes up, on a page that has not seen a keyup yet.
describe('TVHub on a set that sends no OK repeats', () => {
	const NUM_0 = 48;

	beforeEach(() => {
		remote.keyupSeen = false;
	});

	it('turns gallery mode on with OK held for a second from the menu and starts nothing', () => {
		draw();
		send('keydown', K.OK);
		wait(1000);
		send('keyup', K.OK);
		wait(1000);
		expect(hubProps.onAction).not.toHaveBeenCalled();
		expect(hubProps.updateSetting).toHaveBeenCalledTimes(1);
		expect(hubProps.updateSetting).toHaveBeenCalledWith('hubGallery', true);
		expect(mode()).toBe('gallery');
	});

	it('still starts the focused item on a quick OK', () => {
		draw();
		send('keydown', K.OK);
		wait(120);
		send('keyup', K.OK);
		wait(1000);
		expect(hubProps.onAction).toHaveBeenCalledTimes(1);
		expect(hubProps.onAction).toHaveBeenCalledWith(ROWS[0].entries[0].action);
		expect(hubProps.updateSetting).not.toHaveBeenCalled();
	});

	it('drops a press the page loses focus during', () => {
		draw();
		send('keydown', K.OK);
		wait(200);
		act(() => { window.dispatchEvent(new Event('blur')); });
		wait(1000);
		send('keyup', K.OK);
		expect(hubProps.onAction).not.toHaveBeenCalled();
		expect(hubProps.updateSetting).not.toHaveBeenCalled();
		expect(mode()).toBe('menu');
	});

	it('switches gallery mode with 0, once a press however long it is held', () => {
		draw();
		send('keydown', NUM_0);
		send('keydown', NUM_0);
		send('keydown', NUM_0);
		expect(mode()).toBe('menu');
		expect(send('keyup', NUM_0)).toBe(true);
		expect(hubProps.updateSetting).toHaveBeenCalledTimes(1);
		expect(hubProps.updateSetting).toHaveBeenLastCalledWith('hubGallery', true);
		expect(mode()).toBe('gallery');
		press(NUM_0);
		expect(hubProps.updateSetting).toHaveBeenLastCalledWith('hubGallery', false);
		expect(mode()).toBe('menu');
		expect(hubProps.onAction).not.toHaveBeenCalled();
	});

	it('leaves 0 alone while a start is on its way', () => {
		draw();
		redraw({leaving: true});
		press(NUM_0);
		expect(hubProps.updateSetting).not.toHaveBeenCalled();
		expect(mode()).toBe('menu');
	});
});
