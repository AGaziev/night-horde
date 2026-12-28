// #709. The evolutions of the own hero, opened from the portrait in the lobby: pick one, see the reel and what to press.
// #708: «Попробовать» takes the open pair to the sandbox.
// Nothing is loaded before the window opens, only the open reel is loaded after, closing lets everything go.
import { HEROES } from '/shared/content.js';
import { evolutionCards, evolutionPairs } from '/shared/evolutions.js';
import { REELS } from '/shared/reels.js';
import { moveIcon, weaponIcon } from './smithy.js';

export function setupEvolutionReels({ doc = document, win = window, ownHero, canTry = () => false, onTry = () => {} }) {
	const $ = id => doc.getElementById(id);
	const el = (tag, cls, text) => {
		const n = doc.createElement(tag);
		n.className = cls;
		if (text) n.textContent = text;
		return n;
	};
	const opener = $('evolutions-open'), dialog = $('evolutions'), title = $('evolutions-title'), tabs = $('evolutions-list');
	const screen = $('evolutions-reel'), video = screen.querySelector('video'), steps = $('evolutions-steps'), words = $('evolutions-words'), attempt = $('evolutions-try');
	const calm = win.matchMedia('(prefers-reduced-motion: reduce)');
	const urls = new Map();
	let open = null, loading = null;

	function label() {
		const text = (video.paused ? 'Показать' : 'Остановить') + ' ролик';
		screen.classList.toggle('paused', video.paused && video.hasAttribute('src')); // no sign while it loads
		if (screen.title === text) return;
		screen.title = text;
		screen.setAttribute('aria-label', text); // or the sign of the pause becomes the name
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
		screen.hidden = true;
		steps.replaceChildren(); // the empty line stays: the window keeps its height
		words.hidden = false;
	}
	function drop() {
		loading?.abort();
		loading = null;
		video.pause();
		video.removeAttribute('src');
		video.load();
	}

	async function choose(id, next) {
		if (open === id) return;
		drop();
		open = id;
		for (const tab of tabs.children) tab.setAttribute('aria-pressed', String(tab.dataset.reel === id));
		words.replaceChildren(...[id, next].map(card => el('span', '', evolutionCards[card][2] + '. ' + evolutionCards[card][3])));
		if (!REELS[id]) return tell();
		words.hidden = true;
		screen.hidden = false;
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
			if (calm.matches) {
				video.currentTime = (REELS[id][1] ?? REELS[id][0])[0] + .3;
				label();
			} else play();
		} catch {
			if (!mine.signal.aborted) tell();
		}
	}

	const refresh = () => { attempt.hidden = !canTry(); };
	attempt.addEventListener('click', () => onTry(open));
	opener.addEventListener('click', () => {
		refresh();
		const pairs = evolutionPairs(ownHero());
		title.textContent = 'Эволюции · ' + HEROES[ownHero()].name;
		tabs.replaceChildren(...pairs.map(([first, then]) => {
			const tab = el('button', 'reel-tab'), pics = el('span', 'reel-pics');
			tab.type = 'button';
			tab.dataset.reel = first;
			pics.append(weaponIcon(first), weaponIcon(then));
			tab.append(pics, el('b', '', evolutionCards[first][2]), el('span', '', 'затем ' + evolutionCards[then][2]));
			tab.addEventListener('click', () => choose(first, then));
			return tab;
		}));
		dialog.showModal();
		choose(...pairs[0]);
	});
	// A click on the dark around the window closes it, a click on its own padding does not.
	dialog.addEventListener('click', e => {
		if (e.target !== dialog) return;
		const r = dialog.getBoundingClientRect();
		if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
	});
	dialog.addEventListener('close', () => {
		drop();
		for (const url of urls.values()) URL.revokeObjectURL(url);
		urls.clear();
		open = null;
	});
	return { refresh, close: () => dialog.close() };
}
