import {useCallback, useState} from 'react';

import {clock, filmLine, filmTitle, joined} from '../../fast/logic';
import {getServerUrl} from '../../services/jellyfinApi';
import {getBackdropId, getImageUrl} from '../../utils/helpers';

// The loading signs of a Samsung TV. Their styles are in fast.less, which every start on a TV loads.
const Moving = () => <div className="fast-bar fast-moving"><i /></div>;

const Hint = ({keys, text}) => <span><b className="fast-cap">{keys}</b><span>{text}</span></span>;

export const LoadingLine = ({small, message}) => (
	<div className={`fast-load fast-load-line${small ? ' fast-load-small' : ''}`} data-loading="line">
		{message && <span>{message}</span>}
		<Moving />
	</div>
);

// The start screen that the fast page made for this launch.
const StartScreen = ({screen}) => {
	const put = useCallback((box) => box?.appendChild(screen), [screen]);
	return <div ref={put} />;
};

export const LoadingPage = ({launch}) => (launch?.screen ? <StartScreen screen={launch.screen} /> : (
	<div className="fast-load fast-load-screen fast-load-page" data-loading="page">
		<div className="fast-clock">{clock(Date.now())}</div>
		<div className="fast-title">Loading</div>
		<div className="fast-load-under"><Moving /></div>
	</div>
));

export const LoadingScreen = ({item, picture}) => {
	const [failed, setFailed] = useState(null);
	const backdropId = getBackdropId(item);
	// The tag makes it the address of the fast title page, which has the picture in the cache.
	const tag = item.BackdropImageTags?.[0] || item.ParentBackdropImageTags?.[0];
	const url = picture || (backdropId && getImageUrl(item._serverUrl || getServerUrl(), backdropId, 'Backdrop', {maxWidth: 1280, quality: 70, tag}));
	const pictured = Boolean(url) && url !== failed;
	const drop = useCallback(() => setFailed(url), [url]);
	return (
		<div className="fast-load fast-load-screen" data-loading="title">
			{pictured && <img src={url} alt="" onError={drop} />}
			{pictured && <div className="fast-load-shade" />}
			<div className="fast-over-bar">
				<div className="fast-over-logo" />
				<div className="fast-over-title">{filmTitle(item)}</div>
				<div className="fast-over-line">{joined(['Loading', filmLine(item)])}</div>
				<div className="fast-over-times"><Moving /></div>
				<div className="fast-hint">
					{item.Type === 'TvChannel' && <Hint keys="CH ▲▼" text="Channel" />}
					<Hint keys="RETURN" text="Leave" />
				</div>
			</div>
		</div>
	);
};

export const LoadingPlate = ({label}) => (
	<div className="fast-load fast-load-plate" data-loading="plate">
		{label}
		<Moving />
	</div>
);
