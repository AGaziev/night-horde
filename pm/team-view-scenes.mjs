// Scenes of five players for pm/team-view-browser.mjs. Places are world px from the own hero; the view is 1280×720.
export const CAST = [['Анна', 'smith'], ['Борис', 'knight'], ['Вера', 'witch'], ['Глеб', 'herald'], ['Дарья', 'alchemist']];
const turn = (a, r) => [Math.cos(a) * r, Math.sin(a) * r];
export const scenes = {
	// One ally past each edge; the one above has fallen.
	sides: { allies: () => [[-1100, 60], [1100, -300], [60, 900], [-60, -800, 'down']] },
	// Two have fallen past the right edge, close in direction to two standing ones.
	right: { allies: () => [[1100, -260, 'down'], [1200, -180], [1150, 40, 'down'], [1200, 330]] },
	// Everybody in the upper right corner, under the list of allies.
	corner: { allies: () => [[1000, -560], [1100, -640, 'down'], [900, -700], [1300, -520]] },
	// Just past the edge and half behind the HUD: on the screen by coordinates, not by sight.
	edge: { allies: () => [[-560, -320, 'down'], [560, -300, 'down'], [0, 350, 'down'], [650, 60, 'down']] },
	// The finale: the Lord and two fallen in the same direction.
	lord: { lord: [1200, 60], allies: () => [[1300, 160, 'down'], [1250, -120, 'down'], [-1100, 200], [300, 900]] },
	// Everybody walks round the own hero past the edges: how smoothly do the pointers follow?
	orbit: { allies: (t) => [turn(t * 0.35, 1100), turn(t * 0.35 + 0.5, 1000), turn(-t * 0.3 + 2, 1200), [...turn(t * 0.2 + 4, 1000), 'down']] },
	// The last two walk past the borderline of merging, back and forth.
	merge: { allies: (t) => [[1100, 0], [1100, 380 + Math.sin(t * 2) * 90], [-1100, 0], [-1100, -380 + Math.sin(t * 3) * 90]] },
	// The usual minutes of a run: a hand of cards is open, a caravan goes far away, two allies are down below.
	hand: { hand: 4, at: 212, allies: () => [[-900, 500, 'down'], [200, 800, 'down'], [900, 500], [-1000, -200]] },
	// Two allies fell side by side behind the hand of cards, and the chat is open over a fallen one.
	pairBelow: { hand: 4, at: 212, allies: () => [[60, 800, 'down'], [120, 700, 'down'], [-1100, 60], [-1100, -200]] },
	pairSide: { hand: 4, at: 212, allies: () => [[500, 600, 'down'], [600, 650, 'down'], [-1100, 60], [-1100, -200]] },
	chatOpen: { chat: true, at: 212, allies: () => [[-460, 240, 'down'], [-1100, 500, 'down'], [1100, 60], [1100, -200]] },
	handUp: { hand: 4, at: 212, allies: () => [[-300, -700, 'down'], [500, -800], [1000, 350, 'down'], [1100, 200]] },
	// The whole squad fights a natural wave of the late run, every hero with one evolution; two allies fall next to the own
	// hero. Bots move everybody: pm/team-view-record.mjs records this fight once, pm/team-view-replay.mjs plays the same
	// recording in any version of the client.
	fight: { fight: true, at: 300, falls: [[9, 3], [13, 5]],
		cards: [['smithNails', 'smithTurnip'], ['knightOle', 'knightHares'], ['witchBroom', 'witchThief'], ['heraldCall', 'heraldPeal'], ['alchemistTiny', 'alchemistGiant']] },
	fight2: { fight: true, at: 300, seed: 77, falls: [[9, 2], [13, 4]],
		cards: [['smithAccordion', 'smithDance'], ['knightSpringboard', 'knightAcrobats'], ['witchHat', 'witchToad'], ['heraldAlarm', 'heraldStrikes'], ['quicksilver', 'gild']] },
	// The knight's springboard and gate among the living crowd: he stays on his feet and dashes as soon as he can (#705).
	spring: { fight: true, at: 300, seed: 41, dasher: 2, falls: [[12, 5]],
		cards: [['smithAccordion', 'smithDance'], ['knightSpringboard', 'knightAcrobats', 'outpost'], ['witchHat', 'witchToad'], ['heraldCall', 'heraldPeal'], ['quicksilver', 'gild']] },
	spring2: { fight: true, at: 300, seed: 512, dasher: 2, falls: [[12, 3]],
		cards: [['smithNails', 'smithTurnip'], ['knightSpringboard', 'outpost', 'knightDoor'], ['witchBroom', 'witchThief'], ['heraldAlarm', 'heraldStrikes'], ['alchemistTiny', 'alchemistGiant']] },
	// Alone, under the blasts of one's own weapon.
	soloSpear: { fight: true, at: 300, seed: 824, cast: [['Анна', 'spearmaiden']], falls: [], cards: [['ranks', 'spearmaidenMaypole', 'spearmaidenTransfer']] },
	soloSmith: { fight: true, at: 300, seed: 77, cast: [['Анна', 'smith']], falls: [], cards: [['smithAccordion', 'smithDance']] },
	fight3: { fight: true, at: 300, seed: 900, falls: [[9, 4], [13, 3]],
		cards: [['whirl', 'smithTop'], ['outpost', 'knightDoor'], ['sabbath', 'cackle'], ['heraldStreet', 'heraldSquare'], ['fuel', 'alchemistSalamander']] },
};
