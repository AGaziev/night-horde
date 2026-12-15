// Static subset of sprites/ogranka/ogranka.json, checked by sprites-ogranka-test.
// Persisted bit order. Never reorder or assign a bit to native or dawn2.
export const PALETTES = [
	{"id":"ashen","name":"Пепельная","tones":["#474c5c","#6c7386","#9aa1b3","#c9cdd8"]},
	{"id":"copper","name":"Медная","tones":["#5a3524","#8c5533","#bd7d4b","#e2ab78"]},
	{"id":"lunar","name":"Лунная","tones":["#5d6370","#9ba1ae","#d3d7de","#f5f3ec"]},
	{"id":"blued","name":"Воронёная","tones":["#2a3040","#323949","#4b5467","#a7b6cc"]},
	{"id":"dawn","name":"Рассветная","tones":["#6d4a3b","#ad774d","#dca76a","#f6dcae"],"shimmer":true},
];
export const SHEETS = {
	sign_candle: {"file":"sign_candle.png","cell":[32,32],"frames":1,"fps":0,"rows":["native","ashen","copper","lunar","blued","dawn","dawn2"]},
	sign_key: {"file":"sign_key.png","cell":[32,32],"frames":1,"fps":0,"rows":["native","ashen","copper","lunar","blued"]},
	sign_owl: {"file":"sign_owl.png","cell":[32,32],"frames":1,"fps":0,"rows":["native","copper","lunar","dawn","dawn2"]},
	sign_moon: {"file":"sign_moon.png","cell":[32,32],"frames":1,"fps":0,"rows":["native","ashen","copper","lunar","blued","dawn","dawn2"]},
	sign_mug: {"file":"sign_mug.png","cell":[32,32],"frames":1,"fps":0,"rows":["native","ashen","lunar","blued","dawn","dawn2"]},
	sign_lantern: {"file":"sign_lantern.png","cell":[32,32],"frames":1,"fps":0,"rows":["native","ashen","copper","lunar","blued","dawn","dawn2"]},
	sign_raven: {"file":"sign_raven.png","cell":[32,32],"frames":2,"fps":2,"rows":["native","copper","lunar","dawn","dawn2"]},
	sign_clip: {"file":"sign_clip.png","cell":[32,32],"frames":1,"fps":0,"rows":["native","ashen","copper","lunar","blued","dawn","dawn2"]},
	sign_inkwell: {"file":"sign_inkwell.png","cell":[32,32],"frames":1,"fps":0,"rows":["native","ashen","copper","lunar","blued","dawn","dawn2"]},
	sign_horseshoe: {"file":"sign_horseshoe.png","cell":[32,32],"frames":1,"fps":0,"rows":["native","ashen","copper","lunar","blued","dawn","dawn2"]},
	sign_hourglass: {"file":"sign_hourglass.png","cell":[32,32],"frames":1,"fps":0,"rows":["native","ashen","copper","lunar","blued","dawn","dawn2"]},
	plate_parchment: {"file":"plate_parchment.png","cell":[96,48],"frames":1,"fps":0,"rows":["native","ashen","copper","lunar","blued","dawn","dawn2"]},
	plate_iron: {"file":"plate_iron.png","cell":[96,48],"frames":1,"fps":0,"rows":["native","ashen","copper","lunar","blued","dawn","dawn2"]},
	plate_stars: {"file":"plate_stars.png","cell":[96,48],"frames":1,"fps":0,"rows":["native","ashen","copper","lunar","blued","dawn","dawn2"]},
	plate_table: {"file":"plate_table.png","cell":[96,48],"frames":1,"fps":0,"rows":["native","ashen","copper","lunar","blued","dawn","dawn2"]},
	plate_board: {"file":"plate_board.png","cell":[96,48],"frames":1,"fps":0,"rows":["native","ashen","copper","lunar","blued","dawn","dawn2"]},
	plate_dawn: {"file":"plate_dawn.png","cell":[96,48],"frames":4,"fps":4,"rows":["native","ashen","lunar","blued"]},
	skin_knife_feather: {"file":"skin_knife_feather.png","cell":[32,32],"frames":4,"fps":12,"rows":["native","ashen","copper","lunar","blued","dawn","dawn2"]},
	skin_knife_office: {"file":"skin_knife_office.png","cell":[32,32],"frames":4,"fps":12,"rows":["native","ashen","copper","lunar","blued","dawn","dawn2"]},
	skin_bolt_candle: {"file":"skin_bolt_candle.png","cell":[32,32],"frames":4,"fps":12,"rows":["native","ashen","copper","lunar","blued","dawn","dawn2"]},
	skin_sickle_moon: {"file":"skin_sickle_moon.png","cell":[32,32],"frames":4,"fps":12,"rows":["native","ashen","copper","lunar","blued","dawn","dawn2"]},
	skin_spear_quill: {"file":"skin_spear_quill.png","cell":[32,32],"frames":4,"fps":12,"rows":["native","ashen","copper","lunar","blued","dawn","dawn2"]},
	skin_orbit_mug: {"file":"skin_orbit_mug.png","cell":[32,32],"frames":4,"fps":12,"rows":["native","ashen","copper","lunar","blued","dawn","dawn2"]},
};
export const FACETS = Object.freeze(PALETTES.map(p => p.id));
export const facetBit = key => FACETS.includes(key) ? 1 << FACETS.indexOf(key) : 0;
export const facetName = key => PALETTES.find(p => p.id === key)?.name ?? 'Родной вид';
