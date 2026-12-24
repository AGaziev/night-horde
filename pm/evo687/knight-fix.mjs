// Scenes of the last round: every refusal and pause named by the independent player.
const ring = (n, hp, r0, r1, seed = 41) => ({ spawn }) => { let q = seed; const r = () => ((q = q * 16807 % 2147483647) / 2147483647); for (let i = 0; i < n; i++) { const a = r() * 6.283, d = r0 + (r1 - r0) * r(); spawn(Math.cos(a) * d, Math.sin(a) * d, ['ghoul', 'skel', 'ghoul', 'bat', 'ghoul', 'wisp'][i % 6], hp); } };
const side = (n, x, y, hp = 6) => ({ spawn }) => { for (let i = 0; i < n; i++) { const u = (i - (n - 1) / 2) * 24, d = 190 + i % 3 * 40; spawn(x * d - y * u, y * d + x * u, ['ghoul', 'skel', 'ghoul', 'bat', 'skel', 'wisp'][i % 6], hp); } };
const film = (cards, setup, play, more = {}) => ({ cards: ['teeth', ...cards], waves: false, hp: 5000, at: 165, seed: 3, setup, play, ...more });
// Whole 1280x720 pictures: the recorded video loses its lowest stripe.
const series = async (k, name, n, gap = 60) => { for (let i = 0; i < n; i++) { await k.shot(name + String(i).padStart(2, '0')); await k.wait(gap); } };
const O = ['outpost'], K = ['outpost', 'knightDoor'], B = ['knightSpringboard'], A = ['knightSpringboard', 'knightAcrobats'];
const wall = async k => { await k.wait(1500); await k.shot('1'); await k.wait(700); await k.shot('2'); await k.press('A', 300); await series(k, 'f', 22, 40); };
const leave = key => async k => { await k.wait(300); await k.dash(key, 260); await k.down(key); await series(k, 'f', 26, 40); await k.up(key); await k.wait(1200); };
export const scenes = {
	fWallUp: film(O, side(12, 0, -1), wall), fWallUp3: film(O, side(3, 0, -1), wall), fWallDown: film(O, side(12, 0, 1), wall), fWallRight: film(O, side(12, 1, 0), wall), fWallLeft: film(O, side(12, -1, 0, 40), wall), fWallTilt: film(O, side(12, .7, -.7), wall),
	fSame: film(K, side(16, 1, 0, 60), async k => { await k.wait(900); await k.press('A', 400); await k.wait(4600); await k.press('D', 330); await k.wait(1500); await k.press('A', 300); await k.wait(3500); }),
	fBoardUp: film(B, ring(60, 6, 60, 300), leave('W')), fBoardDown: film(B, ring(60, 6, 60, 300), leave('S')), fBoardLeft: film(B, ring(60, 6, 60, 300), leave('A')),
	fTowerUp: film(A, ring(60, 6, 60, 300), leave('W')), fTowerDown: film(A, ring(60, 6, 60, 300), leave('S')), fTowerLeft: film(A, ring(60, 6, 60, 300), leave('A')),
	fBossBoard: film(B, ({ spawn }) => { spawn(260, 0, 'ram', 200); }, async k => { await k.wait(900); await k.dash('A', 260); await k.press('A', 200); await series(k, 'f', 24, 40); }),
	fBossWall: film(O, ({ spawn }) => { spawn(300, 0, 'ram', 200); for (let i = 0; i < 6; i++) spawn(200 + i % 2 * 30, -60 + i * 24, 'ghoul', 6); }, async k => { await k.wait(4500); }),
	fTail: film(['knightOle', 'knightHares'], ({ spawn }) => { for (let i = 0; i < 16; i++) spawn(-90 - i % 4 * 30, -70 + i * 10, i % 2 ? 'ghoul' : 'skel', 30); }, async k => { await k.wait(300); await k.press('D', 900); await k.press('W', 1500); await k.press('A', 1200); await k.wait(1200); }),
	// The next stop while the last gate still stands, a turn of a fugitive, the same turn into the pack's face right after it, a lone boss.
	fCross: film(O, side(14, 1, 0, 60), async k => { await k.wait(1300); await k.press('A', 420); await k.wait(1300); await k.press('W', 420); await k.wait(1300); }),
	fFlick: film(['knightOle'], ({ spawn }) => { for (let i = 0; i < 6; i++) spawn(-100 - i % 2 * 30, -60 + i * 24, i % 2 ? 'ghoul' : 'skel', 30); for (let i = 0; i < 12; i++) spawn(90 + i % 4 * 28, -330 - i * 9, i % 2 ? 'ghoul' : 'skel', 30); }, async k => { await k.press('D', 620); await k.press('W', 700); await k.press('D', 1100); await k.wait(900); }),
	fFlickHares: film(['knightOle', 'knightHares'], ({ spawn }) => { for (let i = 0; i < 6; i++) spawn(-100 - i % 2 * 30, -60 + i * 24, i % 2 ? 'ghoul' : 'skel', 30); }, async k => { await k.press('D', 620); await k.press('W', 1500); await k.press('A', 700); await k.wait(1600); }),
	fMask: film(['knightOle', 'knightHares'], ({ spawn }) => { spawn(300, 0, 'ram', 200); }, async k => { await k.press('D', 620); await k.press('W', 1500); await k.wait(1500); }),
	// Surrounded: stops, sees where the gate stands and walks into it.
	fDoorTrap: film(K, ring(50, 4, 70, 330, 1907), async ({ wait, human }) => {
		let s = 0, to;
		await wait(300);
		await human(5000, v => {
			const g = v.extra?.[0];
			if (!s) { s = v.t; return { x: 1, y: 0 }; }
			if (!to) { if (g && v.t - s > .7) to = { x: Math.cos(g[3] / 100), y: Math.sin(g[3] / 100), at: v.t }; return { x: 0, y: 0 }; }
			return v.t - to.at < .9 ? to : null;
		});
	}),
	fBossGate: film(K, ({ spawn }) => { spawn(300, 0, 'ram', 200); }, async k => { await k.press('A', 200); await k.wait(2600); await k.press('D', 400); await k.wait(1200); }),
	fEliteGate: film(O, ({ spawn }) => { spawn(220, 0, 'brute', 200).elite = true; }, async k => { await k.press('A', 200); await k.wait(3500); }),
	fDoorFar: film(K, side(12, 1, 0, 30), async k => { await k.wait(500); await k.press('D', 700); await k.wait(1500); }),
};
