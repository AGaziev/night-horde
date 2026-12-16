// Issue #13: room text chat — limits, isolation, retry without duplicates, history only in room memory.
import assert from 'node:assert/strict';
import { Chat } from './chat.js';
import { CHAT, sanitizeChatText } from '../public/shared/chat.js';
import { Hub } from './game.js';

// Normalisation: whitespace, control/bidi characters, length in code points. Markup stays text (rendered via textContent).
assert.equal(sanitizeChatText('  привет \n\n  команда\t '), 'привет команда');
assert.equal(sanitizeChatText('a\u0000b‮c​d'), 'abcd');
assert.equal(sanitizeChatText('<img src=x onerror=alert(1)>'), '<img src=x onerror=alert(1)>');
assert.equal(sanitizeChatText('я'.repeat(500)).length, CHAT.textMax);
assert.equal([...sanitizeChatText('😀'.repeat(300))].length, CHAT.textMax, 'cut by code points, no broken surrogate pair');
assert.equal(sanitizeChatText(42), '');
assert.equal(sanitizeChatText('   '), '');

let now = 1000;
const chat = new Chat(() => now);
const cid = (n) => 'cid-' + String(n).padStart(6, '0');
assert.deepEqual(chat.accept(1, 'Аня', '   ', cid(1)), { error: 'Пустое сообщение', cid: cid(1) });
assert.equal(chat.accept(1, 'Аня', 'x', 'bad cid!').error, 'Ошибка отправки');
assert.equal(chat.accept(1, 'Аня', 'x', 'short').error, 'Ошибка отправки');
const first = chat.accept(1, 'Аня', 'привет', cid(1));
assert.deepEqual(first.message, { id: 1, pid: 1, name: 'Аня', text: 'привет', at: 1000, cid: cid(1) });
// Retry with the same cid returns the stored message and is not rate-limited or logged twice.
const again = chat.accept(1, 'Аня', 'привет', cid(1));
assert.equal(again.duplicate, true);
assert.equal(again.message, first.message);
assert.equal(chat.snapshot().length, 1);
// Burst of 4 per player, then refill one per refillMs.
for (let i = 2; i <= CHAT.burst; i++) assert.ok(chat.accept(1, 'Аня', 'm' + i, cid(i)).message);
assert.deepEqual(chat.accept(1, 'Аня', 'flood', cid(99)), { error: 'Слишком часто', cid: cid(99) });
assert.ok(chat.accept(2, 'Боря', 'other player has own budget', cid(1)).message, 'rate limit is per player');
now += CHAT.refillMs;
assert.ok(chat.accept(1, 'Аня', 'after refill', cid(99)).message, 'a rejected cid can be retried once allowed');
assert.equal(chat.accept(1, 'Аня', 'empty again', cid(100)).error, 'Слишком часто');
// History is capped; ids keep increasing.
for (let i = 0; i < CHAT.history + 10; i++) { now += CHAT.refillMs; chat.accept(3, 'Вера', 'h' + i, cid(1000 + i)); }
const log = chat.snapshot();
assert.equal(log.length, CHAT.history);
assert.equal(log.at(-1).text, 'h' + (CHAT.history + 9));
assert.ok(log.every((m, i) => i === 0 || m.id > log[i - 1].id));
assert.notEqual(chat.snapshot(), chat.snapshot(), 'snapshot is a copy');
// Dedupe memory is bounded per player.
for (let i = 0; i < CHAT.dedupe + 5; i++) { now += CHAT.refillMs; chat.accept(4, 'Гоша', 'd' + i, cid(5000 + i)); }
assert.ok(chat.seen.get(4).size <= CHAT.dedupe);
console.log('Chat model: normalisation, empty/invalid, burst+refill per player, retry dedupe, bounded history: OK');

// Room integration through the Hub: delivery only to the own room, lobby -> run, history on join and reconnect.
const sent = [];
const hub = new Hub((pid, msg) => sent.push({ pid, msg }));
for (const [pid, name] of [[1, 'Аня'], [2, 'Боря'], [3, 'Вера'], [4, 'Гоша']]) hub.addPlayer(pid, name);
hub.handle(1, { t: 'create', hero: 'knight' });
const roomA = hub.players.get(1).room;
hub.handle(2, { t: 'join', code: roomA.code, hero: 'knight' });
hub.handle(3, { t: 'create', hero: 'knight' });
const roomB = hub.players.get(3).room;
assert.notEqual(roomA, roomB);
const chats = (pid) => sent.filter((s) => s.pid === pid && (s.msg.t === 'chat' || s.msg.t === 'chat-err')).map((s) => s.msg);
assert.deepEqual(chats(2).at(-1), { t: 'chat', code: roomA.code, log: [] }, 'joining player gets the (empty) room history');

sent.length = 0;
hub.handle(1, { t: 'chat', text: '<b>в атаку</b>', cid: cid(1), pid: 3, hero: 'witch', name: 'Подделка' });
const delivered = chats(1).at(-1);
assert.equal(delivered.m.text, '<b>в атаку</b>');
assert.equal(delivered.m.pid, 1, 'author pid comes from the session, not the message');
assert.equal(delivered.m.hero, 'knight', 'snapshot the room hero, ignore spoofed hero');
assert.equal(delivered.m.name, 'Аня', 'author name comes from the room member');
assert.deepEqual(chats(2), [delivered], 'room mate receives it');
assert.deepEqual(chats(3), [], 'another room does not');
assert.deepEqual(chats(4), [], 'a player in the menu does not');

hub.handle(4, { t: 'chat', text: 'не в комнате', cid: cid(1) });
assert.equal(sent.filter((s) => s.msg.t === 'chat' && s.msg.m?.text === 'не в комнате').length, 0, 'no room — no chat');

sent.length = 0;
hub.handle(1, { t: 'chat', text: '<b>в атаку</b>', cid: cid(1) });
assert.deepEqual(chats(2), [], 'retry with the same cid is not broadcast again');
assert.equal(chats(1).at(-1).m.id, delivered.m.id, 'author gets the stored message back');

sent.length = 0;
hub.handle(2, { t: 'chat', text: 'x'.repeat(5000), cid: cid(2) });
assert.equal(chats(1).at(-1).m.text.length, CHAT.textMax, 'long text is cut, not dropped');
for (let i = 0; i < CHAT.burst; i++) hub.handle(2, { t: 'chat', text: 'spam', cid: cid(10 + i) });
assert.deepEqual(chats(2).at(-1), { t: 'chat-err', code: roomA.code, cid: cid(13), msg: 'Слишком часто' });
assert.equal(chats(1).filter((m) => m.m?.text === 'spam').length, CHAT.burst - 1, 'flood beyond the burst is not delivered');
assert.equal(sent.some((s) => s.msg.t === 'err'), false, 'chat errors do not use the global error toast');

// The run start keeps the chat; history is resent on reconnect.
const roomNow = Date.now() + 60_000;
roomA.chat.now = () => roomNow; // the flood above emptied player 2's budget; let it refill
hub.handle(1, { t: 'start' });
assert.equal(roomA.state, 'play');
sent.length = 0;
hub.handle(2, { t: 'chat', text: 'старт!', cid: cid(30) });
assert.equal(chats(1).at(-1)?.m?.text, 'старт!', 'chat works during the run');
sent.length = 0;
hub.welcome(2);
const resync = chats(2).at(-1);
assert.ok(Array.isArray(resync.log) && resync.log.some((m) => m.text === 'старт!') && resync.log.some((m) => m.text === '<b>в атаку</b>'));
assert.equal(resync.code, roomA.code);
sent.length = 0;
hub.welcome(3);
assert.ok(chats(3).at(-1).log.every((m) => m.text !== 'старт!'), 'resync carries only the own room history');
// #9 late join bypasses addPlayer: the latecomer still gets the room history, also on reconnect while drafting.
sent.length = 0;
hub.handle(4, { t: 'join', code: roomA.code, hero: 'knight' });
assert.equal(sent.filter((s) => s.pid === 4 && s.msg.t === 'err').length, 0, 'late join accepted');
assert.ok(chats(4).at(-1)?.log?.some((m) => m.text === 'старт!'), 'latecomer gets the room history');
sent.length = 0;
hub.welcome(4);
assert.ok(chats(4).at(-1)?.log?.some((m) => m.text === 'старт!'), 'reconnecting latecomer gets the history');
hub.handle(2, { t: 'chat', text: 'привет новичку', cid: cid(31) });
assert.equal(chats(4).at(-1)?.m?.text, 'привет новичку', 'latecomer receives live messages');

// A player who left stops receiving the room chat; the chat text is not written to the run log.
hub.leaveRoom(2);
sent.length = 0;
hub.handle(1, { t: 'chat', text: 'ушёл?', cid: cid(40) });
assert.deepEqual(chats(2), []);
assert.equal(JSON.stringify(roomA.runLog ?? {}).includes('в атаку'), false, 'chat is not part of the run log');
console.log('Chat room: own room only, author from session, retry not rebroadcast, limits, lobby->run, resync history, leave: OK');
