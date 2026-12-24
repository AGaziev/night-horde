// Every task fits between the scheduled boss waves and the caravan.
export const ROUTES = {
	beacons: {
		id:'beacons', name:'Огни дозора', target:'Маяк', count:3, duration:40, color:'#60e6db', group:'form',
		action:'Зажгите маяки по очереди', reward:'выбор с формой атаки',
	},
	seals: {
		id:'seals', name:'Две печати', target:'Печать', count:2, duration:40, color:'#dda1ff',
		action:'Коснитесь обеих печатей в любом порядке', reward:'½ уровня, переброс и изгнание',
	},
	wisp: {
		id:'wisp', name:'Блуждающий огонь', target:'Огонёк', count:1, duration:32, color:'#ffce71', group:'rule',
		action:'Догоните огонёк', reward:'выбор с правилом атаки',
	},
};
export const ROUTE_RADIUS = 50;
export const routeMessage = (def,won) => won ? def.name+' · каждому '+def.reward : def.name+' · время вышло';
