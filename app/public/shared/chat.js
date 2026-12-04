// Room text chat limits shared by the server and the client (#13).
export const CHAT = Object.freeze({
	textMax: 200, // code points after normalisation
	history: 50, // messages kept in room memory and sent on join/reconnect
	burst: 4, // messages a player may send at once
	refillMs: 700, // one more message per this interval
	dedupe: 100, // remembered client ids per player, so a retry never duplicates
});

export const CHAT_CID = /^[A-Za-z0-9_-]{8,64}$/;

// Control characters, zero-width and bidi overrides would hide or reorder text; markup stays as plain text.
const INVISIBLE = /[\u0000-\u001F\u007F-\u009F​-‏‪-‮⁠-⁩﻿]/g;

export function sanitizeChatText(value) {
	if (typeof value !== 'string') return '';
	const text = value.slice(0, CHAT.textMax * 8).replace(/\s+/g, ' ').replace(INVISIBLE, '').trim();
	const points = [...text];
	return points.length > CHAT.textMax ? points.slice(0, CHAT.textMax).join('').trimEnd() : text;
}
