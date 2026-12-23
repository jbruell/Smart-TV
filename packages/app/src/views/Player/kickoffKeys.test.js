import {canKickoffSwitch, handleKickoffKey} from './kickoffKeys';
import {KEYS} from '../../utils/keys';

const press = (keyCode, extra = {}) => ({keyCode, preventDefault: jest.fn(), stopPropagation: jest.fn(), ...extra});
const setup = () => ({onKickoff: jest.fn(), onDismiss: jest.fn(), release: jest.fn()});

describe('canKickoffSwitch', () => {
	test('switches only while the notice is armed and the controls are hidden', () => {
		expect(canKickoffSwitch({kickoff: true})).toBe(true);
		expect(canKickoffSwitch({kickoff: false})).toBe(false);
		expect(canKickoffSwitch({kickoff: true, controlsVisible: true})).toBe(false);
	});

	test.each(['background', 'activeModal', 'carouselOpen', 'liveError', 'promptShown'])('%s refuses the switch', (state) => {
		expect(canKickoffSwitch({kickoff: true, [state]: state === 'activeModal' ? 'audio' : true})).toBe(false);
	});
});

describe('handleKickoffKey', () => {
	test('OK hands the player teardown to the app as release', () => {
		const calls = {...setup(), playingId: 'ch5'};
		const e = press(KEYS.ENTER);
		expect(handleKickoffKey(e, calls)).toBe(true);
		expect(calls.onKickoff).toHaveBeenCalledWith({release: calls.release, playingId: 'ch5'});
		expect(calls.release).not.toHaveBeenCalled();
		expect(e.preventDefault).toHaveBeenCalled();
		expect(e.stopPropagation).toHaveBeenCalled();
	});

	test('a repeated OK is taken but never switches', () => {
		const calls = setup();
		const e = press(KEYS.ENTER, {repeat: true});
		expect(handleKickoffKey(e, calls)).toBe(true);
		expect(calls.onKickoff).not.toHaveBeenCalled();
		expect(e.preventDefault).toHaveBeenCalled();
	});

	test.each([[KEYS.BACK], [27], [8]])('Back (%i) dismisses without switching', (code) => {
		const calls = setup();
		expect(handleKickoffKey(press(code), calls)).toBe(true);
		expect(calls.onDismiss).toHaveBeenCalledTimes(1);
		expect(calls.onKickoff).not.toHaveBeenCalled();
	});

	test.each([KEYS.LEFT, KEYS.UP, KEYS.PLAY, KEYS.RED])('key %i stays the player own', (code) => {
		const calls = setup();
		const e = press(code);
		expect(handleKickoffKey(e, calls)).toBe(false);
		expect(e.preventDefault).not.toHaveBeenCalled();
		expect(calls.onKickoff).not.toHaveBeenCalled();
		expect(calls.onDismiss).not.toHaveBeenCalled();
	});
});
