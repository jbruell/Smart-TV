// OK short and OK hold (phase B 7.2). The short action runs on keyup only. A press still down at
// HOLD_MS is a hold: it fires once and swallows the rest of the press, keyup included.
//
// Samsung sets of 2018 send one keydown for a held OK and no repeats (the keyboard's hold for
// accents relies on the same), so the timer alone marks a hold, never a short press. A keyup that
// arrives late, after a busy main thread delayed the timer, still counts as a hold by its time.
//
// A press that loses its keyup (focus left the page) never runs the short action: blur and reset
// drop it. Until a keyup has been seen, a remote that sends none ends a hold only by a pause in its
// repeats, so a keydown after a gap starts a new press.

import {HOLD_MS} from './hubLogic';

const REPEAT_GAP_MS = 300;

// Learned once per page: the remote is the same for every hub that mounts.
export const remote = {keyupSeen: false};

export const createOkPress = ({onShort, onHold, holdMs = HOLD_MS, now = Date.now}) => {
	let down = false;
	let downAt = 0;
	let swallowing = false;
	let lastRepeatAt = 0;
	let timer = null;

	const clear = () => {
		if (timer) clearTimeout(timer);
		timer = null;
	};

	const hold = () => {
		clear();
		down = false;
		swallowing = true;
		lastRepeatAt = now();
		onHold();
	};

	return {
		// `repeat` is the event's own flag: a repeat with no press of ours under way began before the
		// hub took the keys, and starts nothing.
		keydown (repeat) {
			if (down) return;
			if (swallowing) {
				if (remote.keyupSeen || now() - lastRepeatAt < REPEAT_GAP_MS) {
					lastRepeatAt = now();
					return;
				}
				swallowing = false;
			}
			if (repeat) return;
			down = true;
			downAt = now();
			timer = setTimeout(() => {
				timer = null;
				if (down) hold();
			}, holdMs);
		},
		keyup () {
			remote.keyupSeen = true;
			if (swallowing) {
				swallowing = false;
				return;
			}
			if (!down) return;
			if (now() - downAt >= holdMs) {
				hold();
				swallowing = false;
				return;
			}
			clear();
			down = false;
			onShort();
		},
		reset () {
			clear();
			down = false;
			swallowing = false;
		}
	};
};
