import {launchYouTube, onRelaunch, pickYouTubeId} from '../../../platform-tizen/src/hubSystem';

const installTizen = ({apps = [], launchOk = true, payload = false} = {}) => {
	const hide = jest.fn();
	const launch = jest.fn((id, ok, fail) => (launchOk ? ok() : fail(new Error('no'))));
	global.tizen = {
		application: {
			getAppsInfo: (ok) => ok(apps),
			launch,
			getCurrentApplication: () => ({
				hide,
				getRequestedAppControl: () => ({
					appControl: {data: payload ? [{key: 'PAYLOAD', value: ['{}']}] : []}
				})
			})
		}
	};
	return {hide, launch};
};

afterEach(() => {
	delete global.tizen;
});

describe('pickYouTubeId', () => {
	test('takes the plain YouTube app, not Kids or Music', () => {
		expect(pickYouTubeId([
			{id: 'kids.id', name: 'YouTube Kids'},
			{id: 'music.id', name: 'YouTube Music'},
			{id: 'yt.id', name: 'YouTube'}
		])).toBe('yt.id');
	});
	test('falls back to the id older firmware uses, else nothing', () => {
		expect(pickYouTubeId([{id: '111299001912.app', name: 'Something'}])).toBe('111299001912.app');
		expect(pickYouTubeId([{id: 'x', name: 'YouTube Kids'}])).toBe(null);
		expect(pickYouTubeId(null)).toBe(null);
	});
});

describe('launchYouTube', () => {
	test('launches by the id from the app list and hides the app', async () => {
		const {hide, launch} = installTizen({apps: [{id: 'yt.id', name: 'YouTube'}]});
		await expect(launchYouTube()).resolves.toBe(true);
		expect(launch.mock.calls[0][0]).toBe('yt.id');
		expect(hide).toHaveBeenCalled();
	});
	test('a failed launch keeps the app in front and says so', async () => {
		const {hide} = installTizen({apps: [{id: 'yt.id', name: 'YouTube'}], launchOk: false});
		await expect(launchYouTube()).resolves.toBe(false);
		expect(hide).not.toHaveBeenCalled();
	});
	test('does nothing off Tizen', async () => {
		await expect(launchYouTube()).resolves.toBe(false);
	});
	test('an empty app list launches the id older firmware uses', async () => {
		const {launch} = installTizen({apps: []});
		await expect(launchYouTube(() => false)).resolves.toBe(true);
		expect(launch.mock.calls[0][0]).toBe('111299001912');
	});
	test('a refused app list or a throwing launch fails safely', async () => {
		const {hide} = installTizen();
		global.tizen.application.getAppsInfo = (ok, fail) => fail(new Error('denied'));
		global.tizen.application.launch = () => {
			throw new Error('boom');
		};
		await expect(launchYouTube()).resolves.toBe(false);
		expect(hide).not.toHaveBeenCalled();
	});
	test('cancelled before the call starts nothing', async () => {
		const {launch} = installTizen({apps: [{id: 'yt.id', name: 'YouTube'}]});
		await expect(launchYouTube(() => true)).resolves.toBe(false);
		expect(launch).not.toHaveBeenCalled();
	});
	test('a throwing predicate counts as cancelled', async () => {
		const {launch} = installTizen({apps: [{id: 'yt.id', name: 'YouTube'}]});
		await expect(launchYouTube(() => {
			throw new Error('x');
		})).resolves.toBe(false);
		expect(launch).not.toHaveBeenCalled();
	});

	describe('cancellation while waiting', () => {
		beforeEach(() => jest.useFakeTimers());
		afterEach(() => jest.useRealTimers());

		test('during discovery settles without launching, and a late app list is ignored', async () => {
			const {launch, hide} = installTizen();
			let deliver;
			global.tizen.application.getAppsInfo = (ok) => {
				deliver = ok;
			};
			let cancelled = false;
			const result = launchYouTube(() => cancelled);
			cancelled = true;
			jest.advanceTimersByTime(250);
			await expect(result).resolves.toBe(false);
			deliver([{id: 'yt.id', name: 'YouTube'}]);
			await Promise.resolve();
			expect(launch).not.toHaveBeenCalled();
			expect(hide).not.toHaveBeenCalled();
		});

		test('after dispatch settles false, and a late success does not hide the app', async () => {
			const {hide} = installTizen({apps: [{id: 'yt.id', name: 'YouTube'}]});
			let succeed;
			const launch = jest.fn((id, ok) => {
				succeed = ok;
			});
			global.tizen.application.launch = launch;
			let cancelled = false;
			const result = launchYouTube(() => cancelled);
			await Promise.resolve();
			await Promise.resolve();
			expect(launch).toHaveBeenCalledTimes(1);
			cancelled = true;
			jest.advanceTimersByTime(250);
			await expect(result).resolves.toBe(false);
			succeed();
			expect(hide).not.toHaveBeenCalled();
			expect(launch).toHaveBeenCalledTimes(1);
		});

		test('a success callback that arrives after cancel does not hide the app', async () => {
			const {hide} = installTizen({apps: [{id: 'yt.id', name: 'YouTube'}]});
			let cancelled = false;
			global.tizen.application.launch = (id, ok) => {
				cancelled = true;
				ok();
			};
			await expect(launchYouTube(() => cancelled)).resolves.toBe(false);
			expect(hide).not.toHaveBeenCalled();
		});

		test('a launch callback that never comes times out as a failure', async () => {
			const {hide} = installTizen({apps: [{id: 'yt.id', name: 'YouTube'}]});
			global.tizen.application.launch = () => {};
			const result = launchYouTube();
			await Promise.resolve();
			await Promise.resolve();
			jest.advanceTimersByTime(10000);
			await expect(result).resolves.toBe(false);
			expect(hide).not.toHaveBeenCalled();
		});
	});
});

describe('onRelaunch', () => {
	test('an appcontrol without a payload is a relaunch, one with a payload a deep link', () => {
		installTizen();
		const handler = jest.fn();
		const remove = onRelaunch(handler);
		window.dispatchEvent(new Event('appcontrol'));
		expect(handler).toHaveBeenCalledTimes(1);

		installTizen({payload: true});
		window.dispatchEvent(new Event('appcontrol'));
		expect(handler).toHaveBeenCalledTimes(1);

		remove();
		installTizen();
		window.dispatchEvent(new Event('appcontrol'));
		expect(handler).toHaveBeenCalledTimes(1);
	});
});
