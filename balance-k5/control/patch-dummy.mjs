// Карты берутся, но приёмы не срабатывают ни разу.
const { HOLD } = await import(process.env.APP + '/server/evo-stormcaller-hold.js');
const { ARROW } = await import(process.env.APP + '/server/evo-stormcaller-arrow.js');
HOLD.stop = 1e9; ARROW.first = 1e9;
