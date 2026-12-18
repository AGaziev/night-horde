// vN precedes vN.1. The implicit zero is only for comparison, never a valid suffix.
export function parseGameVersion(value) {
	const parts = typeof value === 'string' && /^v([1-9]\d*)(?:\.([1-9]\d*))?$/.exec(value);
	return parts ? { major: BigInt(parts[1]), minor: BigInt(parts[2] ?? 0) } : null;
}
