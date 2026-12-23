import {KEYS, isBackKey} from '../../utils/keys';

// A kickoff notice takes OK and Back only while nothing of the player's own shows: no controls,
// dialog, carousel, prompt or failed channel.
export const canKickoffSwitch = ({kickoff, background, controlsVisible, activeModal, carouselOpen, liveError, promptShown}) =>
	Boolean(kickoff && !background && !controlsVisible && !activeModal && !carouselOpen && !liveError && !promptShown);

// Returns true when the key was the notice's. OK switches through the app's guarded tune and hands
// over `release`, the player's own teardown. A held OK repeats are taken but never switch, so OK
// held from before the notice cannot tune by accident. Back dismisses the notice. `playingId` is
// what the player plays now, after any channel surfing, so the app can skip a switch to it.
export const handleKickoffKey = (e, {onKickoff, onDismiss, release, playingId}) => {
	const key = e.key || e.keyCode;
	const ok = key === 'Enter' || e.keyCode === KEYS.ENTER;
	const back = isBackKey(e) || key === 'GoBack';
	if (!ok && !back) return false;
	e.preventDefault();
	e.stopPropagation();
	if (back) onDismiss?.();
	else if (!e.repeat) onKickoff?.({release, playingId});
	return true;
};
