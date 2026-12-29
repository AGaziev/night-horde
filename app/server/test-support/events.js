export function disableEvents(room) {
	room.eventSlots = null;
	room.events.next = Infinity;
}
