import fs from 'fs';
import path from 'path';

const mockStart = jest.fn();
const mockMount = jest.fn();
const mockLoaded = {fast: 0, app: 0};
const mockPlatform = {tizen: true};

jest.mock('./polyfills', () => ({}));
jest.mock('./platform', () => ({isTizen: () => mockPlatform.tizen}));
jest.mock('./utils/keys', () => ({registerKeys: () => {}, ESSENTIAL_KEY_NAMES: [], paceArrowKeys: () => {}}));
jest.mock('./fast', () => {
	mockLoaded.fast++;
	return {start: (...args) => mockStart(...args)};
});
jest.mock('./currentApp', () => {
	mockLoaded.app++;
	return {mountCurrentApp: (...args) => mockMount(...args)};
});

const boot = async () => {
	jest.isolateModules(() => {
		require('./index');
	});
	await new Promise((resolve) => setTimeout(resolve, 20));
};

beforeEach(() => {
	document.body.innerHTML = '<div id="root"></div>';
	mockLoaded.fast = mockLoaded.app = 0;
	mockStart.mockReset().mockResolvedValue(undefined);
	mockMount.mockReset().mockResolvedValue(() => {});
	mockPlatform.tizen = true;
});

test('on Tizen the fast pages start and the full app stays unloaded', async () => {
	await boot();
	expect(mockStart).toHaveBeenCalledTimes(1);
	const {root, openApp} = mockStart.mock.calls[0][0];
	expect(document.body.contains(root)).toBe(true);
	expect(mockLoaded).toEqual({fast: 1, app: 0});
	const options = {launch: {type: 'now'}, onExit: () => {}};
	await openApp(options);
	expect(mockMount).toHaveBeenCalledWith(options);
});

test('on the other platforms the full app mounts alone', async () => {
	mockPlatform.tizen = false;
	await boot();
	expect(mockMount.mock.calls).toEqual([[]]);
	expect(mockLoaded.fast).toBe(0);
});

test('the full app mounts when the fast pages fail', async () => {
	jest.spyOn(console, 'error').mockImplementation(() => {});
	mockStart.mockRejectedValue(new Error('broken'));
	await boot();
	expect(mockMount.mock.calls).toEqual([[]]);
	expect(document.body.children).toHaveLength(1);
});

// The size of the built entry is a check of its own. This guards the reason for it.
test('the entry imports neither React nor the app', () => {
	const source = fs.readFileSync(path.resolve('src/index.js'), 'utf8');
	expect(source).not.toMatch(/^import .*(react|\.\/App|\.\/currentApp|\.\/fast)/m);
});
