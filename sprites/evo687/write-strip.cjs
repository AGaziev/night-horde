const { execFileSync } = require('node:child_process');
const { writeFileSync } = require('node:fs');

// Мастер и промежуточные кадры остаются в PNG. Формат поставки задаёт имя в манифесте.
module.exports = function writeStrip(file, png) {
	const bytes = file.endsWith('.webp')
		? execFileSync('cwebp', ['-quiet', '-lossless', '-exact', '-m', '6', '-q', '100', '-o', '-', '--', '-'],
			{ input: png, maxBuffer: 64 * 1024 ** 2 })
		: png;
	writeFileSync(file, bytes);
};
