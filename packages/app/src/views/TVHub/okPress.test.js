import {createOkPress, remote} from './okPress';

jest.mock('../../platform', () => ({getPlatform: () => 'tizen'}));

let clock;
let onShort;
let onHold;
let press;

beforeEach(() => {
	jest.useFakeTimers();
	clock = 0;
	remote.keyupSeen = false;
	onShort = jest.fn();
	onHold = jest.fn();
	press = createOkPress({onShort, onHold, now: () => clock});
});

afterEach(() => jest.useRealTimers());

const wait = (ms) => {
	clock += ms;
	jest.advanceTimersByTime(ms);
};

describe('OK short and hold', () => {
	it('runs the short action on keyup before 600 ms', () => {
		press.keydown();
		wait(200);
		press.keyup();
		expect(onShort).toHaveBeenCalledTimes(1);
		wait(1000);
		expect(onHold).not.toHaveBeenCalled();
	});

	it('toggles at the 600 ms mark and swallows the rest of the press, keyup included', () => {
		remote.keyupSeen = true;
		press.keydown();
		wait(599);
		expect(onHold).not.toHaveBeenCalled();
		wait(1);
		expect(onHold).toHaveBeenCalledTimes(1);
		press.keydown();
		wait(800);
		press.keyup();
		expect(onShort).not.toHaveBeenCalled();
		expect(onHold).toHaveBeenCalledTimes(1);
	});

	it('counts repeats as one press', () => {
		press.keydown();
		press.keydown();
		press.keydown();
		wait(100);
		press.keyup();
		expect(onShort).toHaveBeenCalledTimes(1);
	});

	// The Samsung UE55NU7179 (Tizen 4) reported "hold OK opens the item": one keydown, no repeats,
	// keyup a second later, on a page that had not seen a keyup yet.
	describe('a held OK on a fresh page, before any keyup was seen', () => {
		beforeEach(() => {
			remote.keyupSeen = false;
		});

		it('holds on one keydown without repeats and never runs the short action on release', () => {
			press.keydown();
			wait(600);
			expect(onHold).toHaveBeenCalledTimes(1);
			wait(400);
			press.keyup();
			expect(onShort).not.toHaveBeenCalled();
			expect(onHold).toHaveBeenCalledTimes(1);
		});

		it('runs a quick press on its keyup and nothing on the timer after it', () => {
			press.keydown();
			wait(150);
			press.keyup();
			wait(1000);
			expect(onShort).toHaveBeenCalledTimes(1);
			expect(onHold).not.toHaveBeenCalled();
		});

		it('never runs the short action from the timer when the keyup is lost', () => {
			press.keydown();
			wait(5000);
			expect(onShort).not.toHaveBeenCalled();
			expect(onHold).toHaveBeenCalledTimes(1);
		});
	});

	it('counts a keyup after 600 ms as a hold when a busy page delayed the timer', () => {
		press.keydown();
		clock += 1000;
		press.keyup();
		expect(onShort).not.toHaveBeenCalled();
		expect(onHold).toHaveBeenCalledTimes(1);
		jest.advanceTimersByTime(1000);
		expect(onHold).toHaveBeenCalledTimes(1);
		press.keydown();
		wait(100);
		press.keyup();
		expect(onShort).toHaveBeenCalledTimes(1);
	});

	it('holds once on repeating keydowns and swallows the keyup, then takes the next press', () => {
		press.keydown();
		for (let t = 0; t < 12; t++) {
			wait(100);
			press.keydown(true);
		}
		press.keyup();
		expect(onHold).toHaveBeenCalledTimes(1);
		expect(onShort).not.toHaveBeenCalled();
		press.keydown();
		wait(100);
		press.keyup();
		expect(onShort).toHaveBeenCalledTimes(1);
	});

	it('starts nothing from a repeat of a press that began before the hub took the keys', () => {
		press.keydown(true);
		wait(1000);
		press.keyup();
		expect(onShort).not.toHaveBeenCalled();
		expect(onHold).not.toHaveBeenCalled();
	});

	it('drops a press reset by a blur, its late keyup included', () => {
		press.keydown();
		wait(300);
		press.reset();
		wait(1000);
		press.keyup();
		expect(onShort).not.toHaveBeenCalled();
		expect(onHold).not.toHaveBeenCalled();
	});

	describe('a remote that sends no keyup', () => {
		it('ends a hold on a pause in the repeats and holds again only on a new long press', () => {
			remote.keyupSeen = false;
			press.keydown();
			for (let t = 0; t < 12; t++) {
				wait(100);
				press.keydown();
			}
			expect(onHold).toHaveBeenCalledTimes(1);
			wait(1000);
			press.keydown();
			wait(600);
			expect(onHold).toHaveBeenCalledTimes(2);
			expect(onShort).not.toHaveBeenCalled();
		});
	});

	it('forgets a press on reset', () => {
		press.keydown();
		press.reset();
		wait(1000);
		expect(onShort).not.toHaveBeenCalled();
		expect(onHold).not.toHaveBeenCalled();
	});
});
