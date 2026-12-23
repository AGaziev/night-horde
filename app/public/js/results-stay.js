// #689: «Ещё раз» of the host returns the whole room to the lobby. Everyone else keeps the results until they leave
// them: the latest lobby waits behind the «В лобби» button. A new run takes the reader along, as it does from the lobby.
export function setupResultsStay({ net, me, enter, notify = () => {}, doc = document }) {
	const button = doc.getElementById('over-lobby'), note = doc.getElementById('over-lobby-note'), again = doc.getElementById('over-again');
	let reading = false; // from `over`, the dawn before the results screen included
	let asked = false; // the own «Ещё раз»
	let lobby = null;
	let results = null; // the last `over`: main.js draws this very message, after the dawn if there is one
	let room = null; // where the player is: results of a room do not hold the lobby of another one

	function paint() {
		button.hidden = note.hidden = !lobby;
		const text = !lobby ? '' : lobby.host === me() ? 'Теперь вы хост. Отряд ждёт вас в лобби.'
			: 'Отряд уже в лобби. Новый забег начнётся и для вас.';
		// The status is read aloud on every write: a lobby update must not repeat it.
		if (note.textContent !== text) note.textContent = text;
	}
	function reset() {
		reading = asked = false;
		lobby = null;
		paint();
	}

	function at(code) {
		if (code === room) return;
		if (room) reset();
		room = code;
	}

	net.on('welcome', (msg) => at(msg.room ?? null));
	// The log comes after every entry. A late hero with nothing to pick gets only it: `start` has no room code.
	net.on('chat', (msg) => { if (msg.code && Array.isArray(msg.log)) at(msg.code); });
	// The server repeats `over` on a reconnect: the own «Ещё раз» may still be on its way, so it is not forgotten here.
	net.on('over', (msg) => {
		reading = true;
		results = msg;
		lobby = null;
		paint();
	});
	// #691: the host left the results before «Ещё раз»: the next one can press it.
	net.on('host', (msg) => {
		if (!reading) return;
		results.host = msg.host;
		again.hidden = msg.host !== me();
		if (!again.hidden) notify('Хост вышел. Теперь вы хост: «Ещё раз» — под итогами.');
	});
	net.on('start', reset);
	net.on('late', (msg) => {
		at(msg.code);
		reset();
	});
	net.on('lobby', (msg) => {
		at(msg.code);
		if (reading && !asked) {
			// The button is under long results: say it once where the reader looks.
			if (!lobby) notify('Отряд уже в лобби. Кнопка «В лобби» — под итогами.');
			lobby = msg;
			paint();
			return;
		}
		reset();
		enter(msg);
	});
	again.addEventListener('click', () => {
		asked = true;
		net.send({ t: 'again' });
	});
	button.addEventListener('click', () => {
		if (!lobby) return;
		// Enter first: the focus moves on from a button that is still visible.
		enter(lobby);
		reset();
	});
	return { reset };
}
