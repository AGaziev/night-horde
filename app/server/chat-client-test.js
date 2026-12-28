// Issue #13: the chat widget renders text as text, retries without duplicates and stays out of the way of controls.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const shared = new URL('../public/shared/chat.js', import.meta.url).href;
const source = fs.readFileSync(new URL('../public/js/chat.js', import.meta.url), 'utf8').replace("'/shared/chat.js'", JSON.stringify(shared));
const { setupChat } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

class Node {
	constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.attrs = {}; this.events = {}; this.hidden = false; this.textContent = ''; this.style = { setProperty() {} }; this.scrollTop = 0; this.scrollHeight = 0; this.clientHeight = 0; }
	set innerHTML(_) { throw Error('innerHTML must not be used for chat text'); }
	append(...n) { this.children.push(...n); }
	replaceChildren(...n) { this.children = n; }
	setAttribute(k, v) { this.attrs[k] = v; }
	getAttribute(k) { return this.attrs[k]; }
	addEventListener(type, fn) { (this.events[type] ??= []).push(fn); }
	emit(type, e = {}) { for (const fn of this.events[type] ?? []) fn({ preventDefault() {}, ...e }); }
	contains(n) { return n === this || this.children.some((c) => c.contains?.(n)); }
	focus() { doc.activeElement = this; }
	blur() { doc.activeElement = null; }
	closest(sel) { return /input|button/.test(sel) && ['INPUT', 'BUTTON'].includes(this.tagName) ? this : null; }
	all() { return [this, ...this.children.flatMap((c) => c.all?.() ?? [])]; }
}
const ids = ['chat', 'chat-toggle', 'chat-unread', 'chat-panel', 'chat-log', 'chat-form', 'chat-input', 'chat-close'];
const dom = Object.fromEntries(ids.map((id) => [id, new Node(id === 'chat-input' ? 'input' : id.includes('toggle') || id.includes('close') ? 'button' : 'div')]));
dom.chat.children = [dom['chat-toggle'], dom['chat-panel']];
dom['chat-panel'].children = [dom['chat-log'], dom['chat-form'], dom['chat-close']];
dom['chat-form'].children = [dom['chat-input']];
const doc = { activeElement: null, getElementById: (id) => dom[id], createElement: (tag) => new Node(tag) };
const win = new Node('window');
const sent = [], timers = new Map();
let timerId = 0, n = 0, changes = 0;
const net = { connected: true, send: (m) => sent.push(m) };
const live = [];
const chat = setupChat({ onLive: m => live.push(m.id), net, doc, win, onChange: () => changes++, newCid: () => 'cid-local-' + (++n), timers: { set: (fn) => { timers.set(++timerId, fn); return timerId; }, clear: (id) => timers.delete(id) } });
const items = () => dom['chat-log'].children;
const texts = () => items().map((li) => li.children.map((c) => c.textContent).join(' | '));

chat.setMe(1);
chat.setScreen('menu');
assert.equal(dom.chat.hidden, true, 'hidden in the menu');
chat.setScreen('lobby');
assert.equal(dom.chat.hidden, false);
chat.join('ABCD');

// Markup from another player stays plain text: no elements are created from it.
const xss = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
chat.receive({ t: 'chat', code: 'ABCD', m: { id: 1, pid: 2, name: '<b>Боря</b>', text: xss, at: 1, cid: 'cid-remote-1' } });
const li = items()[0];
assert.equal(li.children[0].textContent, '<b>Боря</b>');
assert.equal(li.children[1].textContent, xss);
assert.ok(li.all().every((node) => ['LI', 'SPAN'].includes(node.tagName)), 'only li/span nodes, text set via textContent');
assert.equal(dom['chat-unread'].hidden, false, 'unread badge while closed');
assert.equal(dom['chat-unread'].textContent, '1');
assert.match(dom['chat-toggle'].getAttribute('aria-label'), /новых сообщений: 1/);
chat.receive({ t: 'chat', code: 'ABCD', m: { id: 1, pid: 2, name: 'Боря', text: xss, at: 1, cid: 'cid-remote-1' } });
assert.equal(items().length, 1, 'same id is not shown twice');

// Enter opens the panel only when no control has focus.
win.emit('keydown', { code: 'Enter', target: dom['chat-toggle'] });
assert.equal(chat.isOpen(), false, 'Enter on a focused button keeps its own meaning');
win.emit('keydown', { code: 'Enter', target: { closest: () => null } });
assert.equal(chat.isOpen(), true);
assert.equal(doc.activeElement, dom['chat-input'], 'focus moves to the field');
assert.equal(dom['chat-unread'].hidden, true, 'opening clears unread');
assert.equal(changes, 1, 'controller tells main.js about open/close');

// #655: an empty submission stays open; a real send gives the keys back before the echo.
dom['chat-input'].value = '    ';
dom['chat-form'].emit('submit');
assert.equal(sent.length, 0);
assert.equal(chat.isOpen(), true);
assert.equal(doc.activeElement, dom['chat-input']);
dom['chat-input'].value = '  идём   к  каравану ';
dom['chat-form'].emit('submit');
assert.deepEqual(sent, [{ t: 'chat', text: 'идём к каравану', cid: 'cid-local-1' }]);
assert.equal(chat.isOpen(), false, 'sending closes the panel before the echo');
assert.equal(doc.activeElement, null, 'the field releases the movement keys');
assert.equal(dom['chat-input'].value, '');
assert.match(texts().at(-1), /отправка/);

// Enter opens a new draft in battle; a delayed lobby echo must only replace the pending message.
chat.setScreen('game');
win.emit('keydown', { code: 'Enter', target: { closest: () => null } });
assert.equal(chat.isOpen(), true);
dom['chat-input'].value = 'ещё';
chat.receive({ t: 'chat', code: 'ABCD', m: { id: 2, pid: 1, name: 'Аня', text: 'идём к каравану', at: 2, cid: 'cid-local-1' } });
assert.equal(items().length, 2);
assert.equal(texts().at(-1), 'Аня | идём к каравану');
assert.equal(timers.size, 0, 'echo clears the pending timer');
assert.equal(chat.isOpen(), true);
assert.equal(doc.activeElement, dom['chat-input']);
assert.equal(dom['chat-input'].value, 'ещё');

// Server refusal -> "not sent" + retry with the same cid; the echo of a retry is shown once.
dom['chat-form'].emit('submit');
assert.equal(sent.length, 2);
assert.equal(chat.isOpen(), false);
assert.equal(doc.activeElement, null);
chat.error({ t: 'chat-err', code: 'ABCD', cid: 'cid-local-2', msg: 'Слишком часто' });
assert.equal(dom['chat-unread'].hidden, false, 'поздний отказ виден на свёрнутой кнопке в бою');
assert.match(dom['chat-unread'].textContent, /!/);
assert.match(dom['chat-toggle'].getAttribute('aria-label'), /неотправленные сообщения/);
assert.equal(chat.isOpen(), false);
assert.equal(doc.activeElement, null);
chat.open();
assert.match(texts().at(-1), /не отправлено: Слишком часто/);
const retry = items().at(-1).children.find((c) => c.className === 'chat-retry');
assert.equal(retry.textContent, 'Повторить');
dom['chat-input'].value = 'новый черновик';
retry.emit('click');
assert.deepEqual(sent.at(-1), { t: 'chat', text: 'ещё', cid: 'cid-local-2' }, 'retry keeps the client id');
chat.receive({ t: 'chat', code: 'ABCD', m: { id: 3, pid: 1, name: 'Аня', text: 'ещё', at: 3, cid: 'cid-local-2' } });
chat.receive({ t: 'chat', code: 'ABCD', m: { id: 3, pid: 1, name: 'Аня', text: 'ещё', at: 3, cid: 'cid-local-2' } });
assert.equal(texts().filter((t) => t.endsWith('ещё')).length, 1);
assert.equal(items().length, 3, 'после повтора в истории нет лишней строки');
assert.equal(dom['chat-input'].value, 'новый черновик');
assert.equal(doc.activeElement, dom['chat-input']);
assert.equal(dom['chat-unread'].hidden, true);
assert.doesNotMatch(dom['chat-toggle'].getAttribute('aria-label'), /неотправленные/);

// Lost connection or no answer -> "not sent"; a reconnect history keeps unconfirmed local messages.
chat.setScreen('lobby');
dom['chat-input'].value = 'обрыв';
dom['chat-form'].emit('submit');
chat.connection(false);
assert.match(texts().at(-1), /не отправлено: нет связи/);
assert.equal(chat.isOpen(), false);
assert.equal(doc.activeElement, null);
assert.equal(dom['chat-unread'].hidden, false, 'обрыв связи виден на свёрнутой кнопке в лобби');
assert.match(dom['chat-toggle'].getAttribute('aria-label'), /неотправленные сообщения/);
net.connected = true;
chat.open();
dom['chat-input'].value = 'тишина';
dom['chat-form'].emit('submit');
[...timers.values()].at(-1)();
assert.match(texts().at(-1), /не отправлено: нет ответа/);
chat.receive({ t: 'chat', code: 'ABCD', m: { id: 6, pid: 2, text: '6' } });
assert.match(dom['chat-unread'].textContent, /!/);
assert.match(dom['chat-unread'].textContent, /1/);
assert.match(dom['chat-toggle'].getAttribute('aria-label'), /новых сообщений: 1/);
assert.match(dom['chat-toggle'].getAttribute('aria-label'), /неотправленные сообщения/);
chat.receive({ t: 'chat', code: 'ABCD', log: [{ id: 1, pid: 2, name: 'Боря', text: 'x', at: 1, cid: 'cid-remote-1' }, { id: 4, pid: 1, name: 'Аня', text: 'тишина', at: 4, cid: 'cid-local-4' }] });
assert.deepEqual(texts(), ['Боря | x', 'Аня | тишина', 'Вы | обрыв | не отправлено: нет связи | Повторить'], 'history replaces the log, confirmed retry is not duplicated');

// #144 wave 2b: a quick answer to a mark goes through the same path as a typed message; the field is untouched.
chat.open();
dom['chat-input'].value = 'черновик';
assert.equal(chat.say('  Иду! '), true);
assert.deepEqual(sent.at(-1), { t: 'chat', text: 'Иду!', cid: 'cid-local-5' });
assert.equal(chat.isOpen(), true, 'quick replies keep the panel open');
assert.equal(dom['chat-input'].value, 'черновик', 'the draft in the field stays');
assert.match(texts().at(-1), /Иду!/);
assert.equal(chat.say('   '), false, 'nothing to send');
chat.receive({ t: 'chat', code: 'ABCD', m: { id: 5, pid: 2, name: 'Боря', text: 'Тут', cid: 'cid-remote-5' } });
assert.equal(chat.isOpen(), true);
assert.equal(doc.activeElement, dom['chat-input']);
assert.equal(dom['chat-input'].value, 'черновик');

// Submitting offline keeps the failure and its retry visible.
net.connected = false;
const beforeOffline = sent.length;
dom['chat-form'].emit('submit');
assert.equal(sent.length, beforeOffline);
assert.equal(chat.isOpen(), true);
assert.match(texts().at(-1), /не отправлено: нет связи/);
net.connected = true;
items().at(-1).children.find((c) => c.className === 'chat-retry').emit('click');
assert.equal(sent.length, beforeOffline + 1);
assert.deepEqual(sent.at(-1), { t: 'chat', text: 'черновик', cid: 'cid-local-6' });
assert.equal(chat.isOpen(), true, 'retry is not a form submission');
assert.equal(texts().filter((t) => t.includes('черновик')).length, 1);

// Upgrade offer and leaving the room hide/clear it; a new room starts empty.
chat.setScreen('game', { offer: true });
assert.equal(dom.chat.hidden, true);
assert.equal(chat.isOpen(), false, 'hiding closes the panel');
assert.equal(doc.activeElement, null, 'focus leaves the field, keys return to the hero');
chat.setScreen('game');
chat.join('WXYZ');
assert.equal(items().length, 0);
chat.error({ t: 'chat-err', code: 'ABCD', cid: 'cid-local-6' });
assert.equal(dom['chat-unread'].hidden, true, 'ошибка прежней комнаты не переходит в новую');
assert.doesNotMatch(dom['chat-toggle'].getAttribute('aria-label'), /неотправленные/);
chat.toggle();
assert.equal(chat.isOpen(), true);
chat.close();
assert.equal(dom['chat-panel'].hidden, true);
assert.equal(dom['chat-toggle'].getAttribute('aria-expanded'), 'false');
const chunk = (series, part) => ({ t: 'chat', code: 'WXYZ', series, part, log: [{ id: part, pid: 2, name: 'Боря', text: String(part) }] });
chat.receive(chunk(1, 1));
assert.equal(items().length, 0, 'partial history stays hidden');
chat.connection(false);
chat.receive(chunk(1, 2));
assert.equal(items().length, 0);
chat.receive(chunk(2, 1));
chat.receive(chunk(1, 2));
assert.equal(items().length, 0, 'never concatenate different series');
chat.receive(chunk(2, 2));
assert.deepEqual(texts(), ['Боря | 1', 'Боря | 2']);
console.log('Chat client: markup as text, unread, Enter opens, pending/echo, error+retry same cid, offline/timeout, history merge, hide on offer: OK');

chat.join('TEST');
live.length = 0;
const line = (id, more = {}) => ({ id, pid: 1, name: 'Я', text: 'Стой', cid: 'chat-id-' + id, ...more });
const receive = m => chat.receive({ code: 'TEST', m });
chat.receive({ code: 'TEST', log: [line(22)] });
chat.say('Стой');
assert.deepEqual(live, []);
receive(line(21)); // older than history
receive(line(23, { pid: 0, sys: true }));
receive(line(24));
receive(line(24));
receive(line(25));
assert.deepEqual(live, [24, 25]);

// Поздний отказ во время набора и подтверждение из истории после переподключения.
chat.join('LATE');
chat.open();
dom['chat-input'].value = '1';
dom['chat-form'].emit('submit');
const pending = sent.at(-1);
chat.open();
dom['chat-input'].value = '2';
chat.error({ code: 'LATE', cid: pending.cid });
assert.equal(dom['chat-input'].value, '2');
assert.equal(doc.activeElement, dom['chat-input']);
chat.close();
assert.equal(dom['chat-unread'].hidden, false);
chat.receive({ code: 'LATE', log: [{ id: 1, pid: 1, cid: pending.cid, text: pending.text }] });
assert.equal(dom['chat-unread'].hidden, true);
assert.doesNotMatch(dom['chat-toggle'].getAttribute('aria-label'), /неотправленные/);
assert.equal(items().length, 1);
