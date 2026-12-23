// #689: «Ещё раз» of the host returns the whole room to the lobby. Everyone else keeps the results until they leave
// them: the latest lobby waits behind the «В лобби» button. A new run takes the reader along, as it does from the lobby.
export function setupResultsStay({ net, me, enter, notify = () => {}, doc = document }) {
	const button = doc.getElementById('over-lobby'), note = doc.getElementById('over-lobby-note');
	let reading = false; // from `over`, the dawn before the results screen included
	let asked = false; // the own «Ещё раз»
	let lobby = null;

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

	net.on('over', () => {
		reset();
		reading = true;
	});
	net.on('start', reset);
	net.on('late', reset);
	net.on('lobby', (msg) => {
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
	doc.getElementById('over-again').addEventListener('click', () => {
		asked = true;
		net.send({ t: 'again' });
	});
	button.addEventListener('click', () => {
		if (!lobby) return;
		const latest = lobby;
		reset();
		enter(latest);
	});
	return { reset };
}
