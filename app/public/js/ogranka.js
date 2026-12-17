// The artist already translated the mask. Read one finished row, never tint it again.
import { SHEETS, PALETTES, FACETS, facetName } from '/shared/ogranka.js';

export function gem(doc, facet) {
	const n = doc.createElement('i');
	n.className = 'facet-gem';
	n.style.backgroundImage = `var(--ui-gem-${FACETS.indexOf(facet)})`;
	n.setAttribute('aria-hidden', 'true');
	return n;
}

export function accent(node, facet, doc = node.ownerDocument) {
	const p = PALETTES.find(p => p.id === facet);
	if (!p) return;
	const [letter, ...rest] = [...node.textContent];
	const initial = doc.createElement('span');
	initial.textContent = letter;
	initial.className = 'facet-initial';
	node.replaceChildren(initial, rest.join(''));
	node.style.setProperty?.('--facet', p.tones[3]);
	node.dataset.facet = facet;
	node.title = node.textContent + ' · ' + p.name;
}

export function artwork(doc, it, facet, size = 32, images = null) {
	const s = SHEETS[it.sheet];
	const file = 'ogranka/' + s.file;
	const n = doc.createElement('span');
	n.className = 'shop-ico shop-ico-' + size;
	n.dataset.sheet = it.sheet;
	n.dataset.facet = facet || 'native';
	n.title = it.name + ' · ' + facetName(facet);
	n.setAttribute('role', 'img');
	n.setAttribute('aria-label', n.title);
	const row = Math.max(0, s.rows.indexOf(facet));
	Object.assign(n.style, {
		width: size + 'px', height: size + 'px', backgroundImage: `url("${images?.[file] ?? '/sprites/' + file}")`,
		backgroundSize: `${size * s.frames}px ${size * s.rows.length}px`,
		backgroundPosition: `0 ${-row * size}px`,
	});
	n.style.setProperty?.('--alternate', `${-(row + 1) * size}px`);
	if (s.frames > 1) n.style.setProperty?.('--cycle', `facet-cycle ${s.frames / s.fps}s steps(${s.frames}) infinite`);
	n.style.setProperty?.('--end', `${-size * s.frames}px`);
	return n;
}

// CSS border-image cannot address a subrectangle. Cache each cropped frame once per sheet.
const plates = new Map();
function frames(s) {
	if (plates.has(s.file)) return plates.get(s.file);
	const img = new Image();
	img.src = '/sprites/ogranka/' + s.file;
	const ready = img.decode().then(() => {
		const canvas = document.createElement('canvas');
		const [w,h] = s.cell;
		canvas.width = w;
		canvas.height = h;
		const ctx = canvas.getContext('2d');
		ctx.imageSmoothingEnabled = false;
		return s.rows.map((_, y) => Array.from({ length: s.frames }, (_, x) => {
			ctx.clearRect(0,0,w,h);
			ctx.drawImage(img, x*w, y*h, w,h, 0,0,w,h);
			return `url("${canvas.toDataURL()}")`;
		}));
	});
	plates.set(s.file, ready);
	return ready;
}

export function plateArt(node, it, facet, attempt = 0) {
	node.classList.add('shop-plate', 'plate-' + it.id);
	node.title = 'Табличка · ' + it.name + ' · ' + facetName(facet);
	if (!globalThis.Image) return;
	const s = SHEETS[it.sheet], row = Math.max(0, s.rows.indexOf(facet));
	frames(s).then(all => {
		for (const [k, url] of all[row].entries()) node.style.setProperty('--plate' + k, url);
		node.dataset.sheet = it.sheet;
		node.dataset.facet = facet || 'native';
		if (facet === 'dawn') node.style.setProperty('--alternate', all[row + 1][0]);
	}).catch(() => {
		plates.delete(s.file);
		if (attempt < 3) setTimeout(() => { if (node.isConnected) plateArt(node, it, facet, attempt + 1); }, 1500 << attempt);
	});
}
