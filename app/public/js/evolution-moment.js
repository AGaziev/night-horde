import { evolutionPairs, evolutionCards } from '/shared/evolutions.js';
import { evolutionBriefs } from '/shared/card-brief.js';
import { REELS } from '/shared/reels.js';
import { REEL_FRAMES } from '/shared/reel-framing.js';

export class EvolutionPanel {
	constructor(doc, send) {
		this.doc = doc;
		this.send = send;
		this.panel = doc.getElementById('evolution-panel');
		this.clock = doc.getElementById('evolution-clock');
		this.next = doc.getElementById('evolution-next');
		this.list = doc.getElementById('evolution-films');
		this.posters = new Map();
		this.videos = new Map();
	}

	prepare(hero) {
		this.reset();
		for (const [move] of evolutionPairs(hero)) {
			if (!REELS[move]) continue;
			const poster = this.doc.createElement('img');
			poster.alt = '';
			poster.hidden = true;
			poster.fetchPriority = 'high';
			poster.onload = () => { poster.hidden = false; };
			poster.onerror = () => { poster.hidden = true; };
			poster.src = '/reel-posters/' + move + '.webp';
			this.posters.set(move, poster);
		}
		// При холодном возврате сначала запрашиваем все три лёгких кадра.
		for (const move of this.posters.keys()) {
			const video = this.doc.createElement('video');
			const [left, top, width] = REEL_FRAMES[move];
			video.style.width = (10000 / width) + '%';
			video.style.transform = `translate(-${left}%, -${top}%)`;
			video.onplaying = () => { video.className = 'playing'; };
			video.onerror = () => { video.className = ''; };
			video.muted = video.loop = video.playsInline = true;
			video.preload = 'auto';
			video.src = '/reels/' + move + '.mp4';
			video.load();
			this.videos.set(move, video);
		}
		this.hero = hero;
	}

	reset() {
		this.close();
		this.next.hidden = true;
		for (const video of this.videos.values()) {
			video.removeAttribute('src');
			video.load();
		}
		for (const poster of this.posters.values()) poster.removeAttribute('src');
		this.posters.clear();
		this.videos.clear();
	}

	close() {
		for (const video of this.videos.values()) video.pause();
		if (!this.panel.hidden && this.panel.contains(this.doc.activeElement)) this.doc.getElementById('game').focus();
		this.panel.hidden = true;
		this.list.replaceChildren();
		this.flight = null;
	}

	sync(build, now) {
		if (!build.flight) {
			if (this.flight) this.close();
			this.next.hidden = !Number.isFinite(build.nextFlight);
			if (!this.next.hidden) {
				const t = build.nextFlight;
				const label = 'Эволюция в ' + Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
				if (this.next.textContent !== label) this.next.textContent = label;
			}
			return;
		}
		const f = build.flight;
		this.next.hidden = true;
		this.clock.textContent = Math.max(0, Math.ceil(f.until - now)) + ' с';
		if (this.flight?.id === f.id) return;
		this.close();
		this.flight = f;
		this.index = f.index;
		this.panel.hidden = false;
		const paths = evolutionPairs(this.hero);
		for (const [i, id] of f.options.entries()) {
			const button = this.doc.createElement('button');
			button.type = 'button';
			button.setAttribute('aria-keyshortcuts', String(i + 1));
			const [root] = paths.find(pair => pair.includes(id));
			const description = evolutionBriefs[id][1];
			button.setAttribute('aria-description', description);
			button.append(this.preview(id, root, description));
			const key = this.doc.createElement('kbd'), name = this.doc.createElement('strong');
			key.textContent = i + 1;
			name.textContent = evolutionCards[id][2];
			button.append(key, name);
			button.onpointerenter = button.onfocus = () => this.highlight(i);
			button.onclick = () => this.pick(i);
			this.list.append(button);
		}
		this.mark();
	}

	preview(id, root, description) {
		const crop = this.doc.createElement('span');
		crop.className = 'evolution-film';
		crop.setAttribute('aria-hidden', 'true');
		const fallback = this.doc.createElement('span'), icon = this.doc.createElement('span');
		fallback.className = 'evolution-film-brief';
		icon.className = 'arsenal-evolution-icon';
		icon.style.backgroundPositionX = -32 * evolutionCards[id][8] + 'px';
		fallback.append(icon, description);
		crop.append(fallback);
		const video = this.videos.get(root);
		if (video) {
			crop.append(this.posters.get(root), video);
			video.className = '';
			video.currentTime = 0;
			video.play().catch(() => {});
		}
		return crop;
	}

	mark() {
		Array.from(this.list.children).forEach((button, i) => button.setAttribute('aria-pressed', String(i === this.index)));
	}

	highlight(i) {
		if (!this.flight || i === this.index) return;
		this.index = i;
		this.mark();
		this.send({ t: 'evolution-focus', id: this.flight.id, i });
	}

	pick(i) {
		if (this.flight?.options[i]) this.send({ t: 'evolution-pick', id: this.flight.id, i });
	}

	key(event) {
		if (!this.flight || event.altKey || event.ctrlKey || event.metaKey) return false;
		const digit = /^(?:Digit|Numpad)([123])$/.exec(event.code);
		const dir = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.code];
		if (!digit && !dir && event.code !== 'Space') return false;
		if (!event.repeat) {
			if (dir) {
				const n = this.flight.options.length;
				this.list.children[(this.index + dir + n) % n].focus({ preventScroll: true });
			} else this.pick(digit ? Number(digit[1]) - 1 : this.index);
		}
		return true;
	}
}
