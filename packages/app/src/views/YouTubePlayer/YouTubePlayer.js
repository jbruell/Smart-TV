import {useCallback, useEffect, useRef, useState} from 'react';
import $L from '@enact/i18n/$L';

import {
	attachTrailerStream, fetchVideoDetails, fetchVideoStream, isManifestUrl, nativeManifestSkipped, needsHlsJs,
	watchManifestPlayback
} from '../../services/youtubeTrailer';
import {keepScreenOn} from '../../services/video';
import serverLogger from '../../services/serverLogger';
import {KEYS} from '../../utils/keys';
import {isTizen} from '../../platform';
import {LoadingPlate, LoadingScreen} from '../../components/TizenLoading';
import {formatPlaybackDuration} from '../../utils/playbackTimeLabels';
import useRemotePlayerControls from '../Player/useRemotePlayerControls';
import useHeldSeekStep from '../Player/useHeldSeekStep';

import css from './YouTubePlayer.module.less';

const OSD_MS = 3000;
// How long a seek may stay unfinished, well over what a slow one takes.
const SEEK_LIMIT_MS = 15000;
// Longer than a remote takes to start repeating a held key.
const HOLD_GAP_MS = 1000;
const TICKS_PER_SECOND = 10000000;

const noop = () => {};

// A key still held when the player closes must not go on to the screen that comes back. This has
// to stop immediately, since the app listens on the window too.
const swallowUntilReleased = (codes) => {
	let timer = null;
	const onKey = (e) => {
		if (!codes.has(e.keyCode)) return;
		e.preventDefault();
		e.stopImmediatePropagation();
		if (e.type === 'keyup') codes.delete(e.keyCode);
		wait();
	};
	const stop = () => {
		clearTimeout(timer);
		window.removeEventListener('keydown', onKey, true);
		window.removeEventListener('keyup', onKey, true);
	};
	// The key up can get lost, so silence ends it too.
	function wait () {
		clearTimeout(timer);
		if (codes.size) timer = setTimeout(stop, HOLD_GAP_MS);
		else stop();
	}
	window.addEventListener('keydown', onKey, true);
	window.addEventListener('keyup', onKey, true);
	wait();
};

// Plays one YouTube video full screen. A new video takes a new instance.
const YouTubePlayer = ({videoId, startSeconds = 0, seekStep = 10, onClose}) => {
	const videoRef = useRef(null);
	const streamControlsRef = useRef({startWatch: noop, watchSeek: noop, stopWatch: noop, notePlayed: noop, fail: noop});
	const userPausedRef = useRef(false);
	const closedRef = useRef(false);
	const [stream, setStream] = useState(null);
	const [error, setError] = useState(false);
	const [loading, setLoading] = useState(true);
	const [hasStarted, setHasStarted] = useState(false);
	const [paused, setPaused] = useState(false);
	const [time, setTime] = useState({position: startSeconds, duration: 0});
	const [details, setDetails] = useState({title: '', lengthSeconds: 0});
	const [awake, setAwake] = useState(true);
	const [poke, setPoke] = useState(0);
	const {stepBy} = useHeldSeekStep(seekStep);

	const showOsd = () => {
		setAwake(true);
		setPoke((count) => count + 1);
	};

	const readTime = useCallback(() => {
		const {currentTime, duration} = videoRef.current;
		setTime({position: currentTime, duration: Number.isFinite(duration) ? duration : 0});
	}, []);

	const play = () => {
		// A stalled stream behind the error must not start sounding again.
		if (error) return;
		showOsd();
		userPausedRef.current = false;
		const started = videoRef.current.play();
		if (started && started.catch) started.catch(noop);
		setPaused(videoRef.current.paused);
	};

	const pause = () => {
		showOsd();
		userPausedRef.current = true;
		// Pausing before playback starts raises no pause event.
		streamControlsRef.current.stopWatch();
		videoRef.current.pause();
		setPaused(videoRef.current.paused);
	};

	const toggle = () => (videoRef.current.paused ? play() : pause());

	const seekTo = (seconds) => {
		showOsd();
		if (!stream) return;
		const video = videoRef.current;
		const end = video.duration > 0 ? video.duration : Infinity;
		video.currentTime = Math.max(0, Math.min(end, seconds));
		readTime();
	};

	const seekBy = (seconds) => seekTo(videoRef.current.currentTime + seconds);

	const close = useCallback(() => {
		if (closedRef.current) return;
		closedRef.current = true;
		onClose();
	}, [onClose]);

	useRemotePlayerControls({
		pause,
		resume: play,
		playPause: toggle,
		stop: close,
		release: pause,
		seek: (ticks) => seekTo(ticks / TICKS_PER_SECOND),
		rewind: () => seekBy(-seekStep),
		fastForward: () => seekBy(seekStep),
		next: noop,
		previous: noop,
		setAudioStream: noop,
		setSubtitleStream: noop,
		setRepeatMode: noop,
		setShuffle: noop
	});

	const keyRef = useRef(null);
	keyRef.current = (e) => {
		switch (e.keyCode) {
			case KEYS.ENTER:
			case KEYS.PLAY_PAUSE:
				toggle();
				break;
			case KEYS.PLAY:
				play();
				break;
			case KEYS.PAUSE:
				pause();
				break;
			case KEYS.LEFT:
			case KEYS.REWIND:
				seekBy(stepBy(-1));
				break;
			case KEYS.RIGHT:
			case KEYS.FAST_FORWARD:
				seekBy(stepBy(1));
				break;
			case KEYS.STOP:
				close();
				break;
			case KEYS.UP:
			case KEYS.DOWN:
				showOsd();
				break;
			default:
				return false;
		}
		return true;
	};

	useEffect(() => {
		const taken = new Set();
		const onKeyDown = (e) => {
			if (!keyRef.current(e)) return;
			taken.add(e.keyCode);
			e.preventDefault();
			e.stopPropagation();
		};
		const onKeyUp = (e) => {
			if (!taken.delete(e.keyCode)) return;
			e.preventDefault();
			e.stopPropagation();
		};
		window.addEventListener('keydown', onKeyDown, true);
		window.addEventListener('keyup', onKeyUp, true);
		return () => {
			window.removeEventListener('keydown', onKeyDown, true);
			window.removeEventListener('keyup', onKeyUp, true);
			swallowUntilReleased(taken);
		};
	}, []);

	useEffect(() => {
		let cancelled = false;
		fetchVideoStream(videoId, true, '', nativeManifestSkipped()).then((found) => {
			if (cancelled) return;
			if (found) setStream({...found, startTime: startSeconds});
			else setError(true);
		});
		fetchVideoDetails(videoId).then((found) => {
			if (!cancelled && found) setDetails(found);
		}).catch(noop);
		return () => { cancelled = true; };
	}, [videoId, startSeconds]);

	useEffect(() => {
		if (!stream) return undefined;
		const video = videoRef.current;
		const {url, startTime} = stream;
		let cancelled = false;
		let fellBack = false;
		let release = null;
		let watch = null;

		const stopWatch = () => {
			if (watch) watch();
			watch = null;
		};
		const fail = () => {
			stopWatch();
			video.pause();
			setError(true);
		};
		// A manifest that errors or stalls gives way to the 360p file, from where it got to. The 360p
		// file has nothing to give way to.
		const fallBack = () => {
			if (cancelled || fellBack) return;
			if (!isManifestUrl(url)) {
				fail();
				return;
			}
			fellBack = true;
			stopWatch();
			setLoading(true);
			serverLogger.warn(serverLogger.LOG_CATEGORIES.PLAYBACK, 'Shared YouTube video failed on the manifest, trying the 360p file');
			fetchVideoStream(videoId, true, '', true).then((next) => {
				if (cancelled) return;
				if (next) setStream({...next, startTime: video.currentTime > 0 ? video.currentTime : startTime});
				else fail();
			});
		};
		let hasPlayed = false;
		const notePlayed = () => { hasPlayed = true; };
		// Paused by the viewer, or by anything else once it had played. Before that, the element
		// reads as paused while it still waits to start.
		const isPaused = () => userPausedRef.current || (hasPlayed && video.paused);
		const watchSeek = () => {
			stopWatch();
			if (!release || fellBack || isPaused()) return;
			const timer = setTimeout(() => {
				if (video.seeking || !hasPlayed) fallBack();
			}, SEEK_LIMIT_MS);
			watch = () => clearTimeout(timer);
		};
		const startWatch = () => {
			if (video.seeking) {
				watchSeek();
				return;
			}
			stopWatch();
			if (release && !fellBack && !isPaused()) watch = watchManifestPlayback(video, {onStall: fallBack});
		};
		streamControlsRef.current = {startWatch, watchSeek, stopWatch, notePlayed, fail: fallBack};

		const loadHls = needsHlsJs(url) ? import('hls.js').then((m) => m.default) : Promise.resolve(null);
		loadHls.then((Hls) => {
			if (cancelled) return;
			release = attachTrailerStream(video, url, {Hls, audioLanguage: stream.audioLanguage || '', videoOnly: stream.videoOnly, startTime, onError: fallBack});
			if (userPausedRef.current) video.pause();
			else startWatch();
		}).catch(fallBack);

		return () => {
			cancelled = true;
			stopWatch();
			if (release) release();
		};
	}, [stream, videoId]);

	// Declared after the stream effect, so the stream is released before the element is emptied.
	useEffect(() => {
		const video = videoRef.current;
		return () => {
			video.pause();
			// Calling load() here corrupts the Chrome 53 hardware decoder.
			video.src = '';
			video.removeAttribute('src');
			keepScreenOn(false);
		};
	}, []);

	useEffect(() => {
		if (loading || paused) return undefined;
		const timer = setTimeout(() => setAwake(false), OSD_MS);
		return () => clearTimeout(timer);
	}, [loading, paused, poke]);

	const handlePlay = useCallback(() => {
		userPausedRef.current = false;
		setPaused(videoRef.current.paused);
		streamControlsRef.current.startWatch();
	}, []);
	const handlePlaying = useCallback(() => {
		streamControlsRef.current.notePlayed();
		setLoading(false);
		setHasStarted(true);
		// The app can be hidden while the stream is still on its way.
		if (document.hidden) {
			videoRef.current.pause();
			return;
		}
		setPaused(videoRef.current.paused);
		keepScreenOn(true);
	}, []);
	const handlePause = useCallback(() => {
		setPaused(videoRef.current.paused);
		streamControlsRef.current.stopWatch();
		// A new stream raises a late pause for the one it replaced, and still has to be watched.
		streamControlsRef.current.startWatch();
	}, []);
	const handleSeeking = useCallback(() => streamControlsRef.current.watchSeek(), []);
	const handleSeeked = useCallback(() => {
		setLoading(false);
		streamControlsRef.current.startWatch();
	}, []);
	const handleWaiting = useCallback(() => setLoading(true), []);
	const handleCanPlay = useCallback(() => {
		setLoading(false);
		setHasStarted(true);
	}, []);
	const handleError = useCallback(() => streamControlsRef.current.fail(), []);

	const tizen = isTizen();
	const {title} = details;
	const starting = tizen && !hasStarted;

	return (
		<div className={css.player}>
			<video
				ref={videoRef}
				className={css.video}
				autoPlay
				playsInline
				disableRemotePlayback
				onPlay={handlePlay}
				onPlaying={handlePlaying}
				onPause={handlePause}
				onSeeking={handleSeeking}
				onSeeked={handleSeeked}
				onWaiting={handleWaiting}
				onCanPlay={handleCanPlay}
				onTimeUpdate={readTime}
				onDurationChange={readTime}
				onEnded={close}
				onError={handleError}
			/>
			{error && (
				<div className={css.error} role="alert">
					<div className={css.errorTitle}>{$L('Playback Error')}</div>
					<div>{$L('Press BACK to close')}</div>
				</div>
			)}
			{!error && starting && (
				<LoadingScreen
					item={{Name: title, RunTimeTicks: details.lengthSeconds * TICKS_PER_SECOND}}
					picture={`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`}
				/>
			)}
			{!error && tizen && hasStarted && loading && <LoadingPlate label="Loading" />}
			{!error && !starting && (awake || loading || paused) && (
				<div className={css.osd} data-testid="youtube-osd" data-paused={paused ? 'true' : 'false'}>
					{title && <div className={css.title}>{title}</div>}
					<div className={css.status}>
						<svg className={css.icon} viewBox="0 0 24 24" width="32" height="32" fill="currentColor" aria-hidden="true">
							<path d={paused ? 'M6 5h4v14H6zM14 5h4v14h-4z' : 'M8 5v14l11-7z'} />
						</svg>
						<span>{formatPlaybackDuration(time.position)} / {formatPlaybackDuration(time.duration)}</span>
						{loading && !tizen && <span className={css.loading}>{$L('Loading...')}</span>}
					</div>
				</div>
			)}
		</div>
	);
};

export default YouTubePlayer;
