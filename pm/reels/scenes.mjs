// #709. Staged scenes: which cards the hero has, who stands on the meadow, what the hand does.
// World units from the centre of the frame , seconds from its first frame.
//   place  centre of the frame in the world, see meadow.mjs
//   camera [t, x, y, width] keys, the camera glides between them; the frame is 16:9
//   from   where the hero stands `warm` seconds before the first frame
//   foes   [x, y, type, health multiplier]
//   hand   [from, to, keys] keys held in this span; [at, 'dash'] one press of the dash
//   lift   pixels the mark is raised by when something sits on the hero's head
//   attack true when the everyday attack belongs to the move; otherwise it waits, one move at a time
//   hide   methods of the renderer that draw something unrelated to the move
//   slow   [from, to, times] slow motion
//   cut    [from, to] left out of the reel: an effect may be drawn a few frames after its hit
//   steps  [at, words, movement?, seconds?] the caption lights up word by word; a movement also shows its mark beside the hero
const at = (type, hp, ...spots) => spots.map(p => [...p, type, hp]);

export const scenes = {
	sabbath: {
		hero: 'witch', cards: ['sabbath', 'cackle'], length: 3.96, warm: .3,
		place: [3510, 8400], from: [-195, 34],
		camera: [[0, -130, 14, 320], [.45, -110, 14, 325], [.84, 5, 6, 420], [1.4, 2, 5, 405], [2.3, -18, 4, 318]],
		foes: [[-238, 2], [-262, 52], [-268, 24], [-292, -16], [-298, 78], [-318, 40], [-330, 8]].map(p => [...p, 'ghoul', 2.2]),
		hand: [[-1, .7, 'D'], [.7, .85, 'D'], [.7, 'dash'], [1.5, 1.9, 'A']],
		hide: ['drawWitchDouble'], slow: [[.7, .9, 4], [3.26, 3.76, 2]], cut: [[3.15, 3.25]],
		steps: [[.7, 'Рывок', 'dash'], [.83, 'двойник'], [3.26, 'взрыв']],
	},
	witchBroom: {
		hero: 'witch', cards: ['witchBroom', 'witchThief'], length: 4.2, warm: 1.2,
		place: [-2280, -8400], from: [-392, 90],
		camera: [[0, -130, 10, 360], [.6, -120, 5, 360], [1.5, 60, 0, 400], [2.3, 70, 0, 390], [3.3, -170, 75, 400], [4.6, -175, 85, 380]],
		foes: at('ghoul', 3, [80, -50], [108, -4], [125, -78], [140, -30], [160, 14], [170, -52], [60, -8]),
		hand: [[-1.2, -.1, 'D'], [-.1, .7, 'WD'], [.7, 1.4, 'D']], hide: ['drawWitchDouble'], cut: [[3.42, 3.52]],
		steps: [[0, 'Бег к метле', 'run', .7], [.75, 'полёт'], [1.95, 'враг угнал'], [2.6, 'сбил своих']],
	},
	witchHat: {
		hero: 'witch', cards: ['witchHat', 'witchToad'], length: 5.5, warm: .5,
		place: [-4470, -6030], from: [-190, 40],
		camera: [[0, -40, -5, 350], [.8, 10, -26, 360], [1.8, 60, -12, 360], [2.8, 55, -5, 330], [5.5, 55, 0, 320]],
		foes: at('ghoul', 5, [40, -8], [92, -30], [100, 22], [126, -4], [140, 44], [150, -46], [170, 10]),
		hand: [[-1, 1.15, 'D'], [1.15, 1.4, 'SD']], hide: ['drawWitchDouble'], lift: 60,
		steps: [[0, 'Бег вплотную', 'run', .8], [.5, 'шляпа на враге'], [1.8, 'свои его бьют'], [3, 'жаба ест']],
	},
};
