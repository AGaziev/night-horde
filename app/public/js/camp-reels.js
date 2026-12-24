// #709. The reels of the lobby closeup: what every evolution of the chosen hero does and which movement calls it.
// Only the open reel is loaded, everything is let go when the hero changes or the lobby is left.
import { evolutionCards, evolutionPairs } from '/shared/evolutions.js';
import { REELS } from '/shared/reels.js';
import { moveIcon, weaponIcon } from './smithy.js';

export function campReels({ doc = document, win = window, root }) {
	const el = (tag, cls, text) => {
		const n = doc.createElement(tag);
		n.className = cls;
		if (text) n.textContent = text;
		return n;
	};
	const wide = win.matchMedia?.('(min-width: 1280px) and (min-height: 720px)');
	const calm = win.matchMedia?.('(prefers-reduced-motion: reduce)');
	const node = el('div', 'camp-reels'), screen = el('button', 'camp-reel'), video = doc.createElement('video');
	const words = el('p', 'camp-reel-words'), steps = el('ol', 'camp-reel-steps'), tabs = el('div', 'camp-reel-tabs');
	node.hidden = true;
	screen.type = 'button';
	video.muted = video.loop = video.playsInline = true;
	video.setAttribute('aria-hidden', 'true');
	video.tabIndex = -1;
	tabs.setAttribute('role', 'group');
	tabs.setAttribute('aria-label', 'Эволюции героя');
	screen.append(video);
	node.append(screen, words, steps, tabs);

	const urls = new Map();
	let hero = null, asked = null, open = null, loading = null;

	function label() {
		const text = (video.paused ? 'Показать' : 'Остановить') + ' ролик';
		if (screen.title === text) return;
		screen.title = text;
		screen.setAttribute('aria-label', text);
		screen.classList.toggle('paused', video.paused);
	}
	function mark() {
		const now = (REELS[open] ?? []).findLastIndex(s => s[0] <= video.currentTime + .02);
		for (const [i, li] of [...steps.children].entries()) li.classList.toggle('on', i === now);
	}
	// Frame by frame while it plays, so that the words change together with the picture.
	const follow = () => {
		mark();
		if (!video.paused) video.requestVideoFrameCallback?.(follow);
	};
	const play = () => video.play()?.catch(() => label()); // the browser may refuse: the button stays
	video.addEventListener('play', () => { label(); follow(); });
	video.addEventListener('pause', label);
	video.addEventListener('timeupdate', mark);
	video.addEventListener('error', () => { if (video.getAttribute('src')) tell(); });
	screen.addEventListener('click', () => (video.paused ? play() : video.pause()));

	// Without a reel the cards speak for themselves.
	function tell() {
		screen.hidden = steps.hidden = true;
		words.hidden = false;
	}
	function drop() {
		loading?.abort();
		loading = null;
		video.pause();
		video.removeAttribute('src');
		video.load();
	}
	function stop() {
		drop();
		for (const url of urls.values()) URL.revokeObjectURL(url);
		urls.clear();
		hero = open = null;
	}

	async function choose(id, next) {
		if (open === id) return;
		drop();
		open = id;
		for (const tab of tabs.children) tab.setAttribute('aria-pressed', String(tab.dataset.reel === id));
		words.replaceChildren(...[id, next].map(card => el('span', '', evolutionCards[card][2] + '. ' + evolutionCards[card][3])));
		if (!REELS[id]) return tell();
		words.hidden = true;
		screen.hidden = steps.hidden = false;
		steps.replaceChildren(...REELS[id].map(([, text, move]) => {
			const li = el('li', ''), said = el('span', '', text);
			if (move) said.prepend(moveIcon(move, 16));
			li.append(said);
			return li;
		}));
		label();
		const mine = loading = new AbortController();
		try {
			if (!urls.has(id)) {
				const answer = await win.fetch('/reels/' + id + '.mp4', { signal: mine.signal });
				if (!answer.ok) throw Error(answer.status);
				const file = await answer.blob();
				if (mine.signal.aborted) return;
				urls.set(id, URL.createObjectURL(file));
			}
			video.src = urls.get(id);
			// A still reel shows the moment when the evolution is at work.
			if (calm?.matches) video.currentTime = (REELS[id][1] ?? REELS[id][0])[0] + .3;
			else play();
		} catch {
			if (!mine.signal.aborted) tell();
		}
	}

	// True when the hero has reels to show.
	function show(next) {
		asked = next;
		const pairs = next && !root.hidden && wide?.matches ? evolutionPairs(next) : [];
		node.hidden = !pairs.length;
		if (node.hidden) {
			if (hero) stop();
			return false;
		}
		if (hero === next) return true;
		stop();
		hero = next;
		tabs.replaceChildren(...pairs.map(([id, then]) => {
			const tab = el('button', 'camp-reel-tab'), pics = el('span', 'camp-reel-pics');
			tab.type = 'button';
			tab.dataset.reel = id;
			pics.append(weaponIcon(id), weaponIcon(then));
			tab.append(pics, el('b', '', evolutionCards[id][2]), el('span', '', evolutionCards[then][2]));
			tab.addEventListener('click', () => choose(id, then));
			return tab;
		}));
		choose(...pairs[0]);
		return true;
	}
	// Leaving for the fight frees the reels, coming back brings them again.
	if (win.MutationObserver) new win.MutationObserver(() => show(asked)).observe(root, { attributes: true, attributeFilter: ['hidden'] });
	wide?.addEventListener?.('change', () => {
		root.querySelector('#camp-closeup')?.classList.toggle('has-reels', show(asked));
	});
	return { node, show };
}
