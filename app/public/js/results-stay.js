// #689: «Ещё раз» of the host returns the whole room to the lobby. Everyone else keeps the results until they leave
// them: the latest lobby waits behind the «В лобби» button. A new run takes the reader along, as it does from the lobby.
export function setupResultsStay({ net, me, enter, notify = () => {}, doc = document }) {
	const button = doc.getElementById('over-lobby'), note = doc.getElementById('over-lobby-note');
	let reading = false; // from `over`, the dawn before the results screen included
	let asked = false; // the own «Ещё раз»
	let lobby = null;
	let room = null; // whose results are read: a link opened from them leads to another room at once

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

	net.on('welcome', (msg) => { room = msg.room ?? null; });
	// The server repeats `over` on a reconnect: the own «Ещё раз» may still be on its way, so it is not forgotten here.
	net.on('over', () => {
		reading = true;
		lobby = null;
		paint();
	});
	net.on('start', reset);
	net.on('late', (msg) => {
		room = msg.code;
		reset();
	});
	net.on('lobby', (msg) => {
		if (reading && !asked && msg.code === room) {
			// The button is under long results: say it once where the reader looks.
			if (!lobby) notify('Отряд уже в лобби. Кнопка «В лобби» — под итогами.');
			lobby = msg;
			paint();
			return;
		}
		room = msg.code;
		reset();
		enter(msg);
	});
	doc.getElementById('over-again').addEventListener('click', () => {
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
