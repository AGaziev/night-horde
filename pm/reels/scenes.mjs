// #709. Staged scenes: which cards the hero has, who stands on the meadow, what the hand does.
// World units from the centre of the frame (480x270 of them are seen), seconds from its first frame.
//   place  centre of the frame in the world, see meadow.mjs
//   from   where the hero stands `warm` seconds before the first frame
//   foes   [x, y, type, health multiplier]
//   hand   [from, to, keys] keys held in this span; [at, 'dash'] one press of the dash
//   attack true when the everyday attack belongs to the move; otherwise it waits, one move at a time
//   hide   methods of the renderer that draw something unrelated to the move
//   slow   [from, to, times] slow motion
//   steps  [at, words, movement?] the caption lights up word by word; a movement also shows its mark beside the hero
export const scenes = {
	sabbath: {
		hero: 'witch', cards: ['sabbath', 'cackle'], length: 5, warm: .3,
		place: [3510, 8400], from: [-195, 34],
		foes: [[-238, 2], [-262, 52], [-268, 24], [-292, -16], [-298, 78], [-318, 40], [-330, 8]].map(p => [...p, 'ghoul', 2.2]),
		hand: [[-1, .7, 'D'], [.7, .85, 'D'], [.7, 'dash'], [1.5, 1.56, 'A']],
		hide: ['drawWitchDouble'], slow: [[.7, .9, 3]],
		steps: [[.7, 'Рывок', 'dash'], [.83, 'двойник'], [3.2, 'взрыв']],
	},
};
