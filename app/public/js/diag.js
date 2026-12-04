// #16: `?diag=1` shows the last touch and pointer events, the visual viewport and the page scroll over the game, with
// a copy button, so a phone check inside the Bitrix24 app can show what the game received before the container
// closed. Nothing is sent anywhere; without the parameter nothing is created.
const TYPES = ['pointerdown', 'pointerup', 'pointercancel', 'lostpointercapture', 'touchstart', 'touchend', 'touchcancel',
	'visibilitychange', 'pagehide', 'blur'];
const KEEP = 14;

export function setupDiag(params, doc = document) {
	if (params.get('diag') !== '1') return null;
	const box = doc.createElement('div');
	box.className = 'diag';
	box.setAttribute('aria-hidden', 'true');
	const pre = doc.createElement('pre');
	const copy = doc.createElement('button');
	copy.type = 'button';
	copy.className = 'diag-copy';
	copy.textContent = 'Скопировать';
	box.append(copy, pre);
	doc.body.append(box);
	const lines = [];
	const describe = (t) => !t ? '-' : t === doc ? 'document' : t === window ? 'window'
		: (t.id ? '#' + t.id : (t.tagName || '?').toLowerCase() + (t.className && typeof t.className === 'string' ? '.' + t.className.split(' ')[0] : ''));
	const state = () => {
		const v = window.visualViewport;
		return `vv ${v ? `${Math.round(v.width)}×${Math.round(v.height)} ×${v.scale.toFixed(2)} +${Math.round(v.offsetTop)}` : '-'}`
			+ ` · scroll ${Math.round(scrollX)},${Math.round(scrollY)} · ${innerWidth}×${innerHeight}`
			+ ` · ${doc.visibilityState} · ${window.parent !== window ? 'iframe' : 'top'}`;
	};
	const render = () => { pre.textContent = [state(), ...lines].join('\n'); };
	const log = (e) => {
		const t = (performance.now() / 1000).toFixed(2);
		const at = 'clientX' in e ? ` ${Math.round(e.clientX)},${Math.round(e.clientY)}` : e.touches ? ` ${e.touches.length}f` : '';
		const kind = e.pointerType ? ` ${e.pointerType}${e.isPrimary ? '' : '²'} #${e.pointerId}` : '';
		lines.unshift(`${t} ${e.type}${kind}${at} → ${describe(e.target)}`);
		lines.length = Math.min(lines.length, KEEP);
		render();
	};
	for (const type of TYPES) (type === 'visibilitychange' ? doc : window).addEventListener(type, log, { capture: true, passive: true });
	window.visualViewport?.addEventListener('resize', render);
	window.visualViewport?.addEventListener('scroll', render);
	addEventListener('scroll', render, { capture: true, passive: true });
	copy.addEventListener('click', () => { navigator.clipboard?.writeText(pre.textContent).catch(() => {}); });
	render();
	return { lines };
}
