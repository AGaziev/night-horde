// Текстовое представление узлов в тестовом DOM карточек. Учитываем имя изображения
// и невидимые поддеревья при чтении всей кнопки или строки с подписью.
export function accessibleText(node) {
	const attr = name => node.getAttribute?.(name);
	if (node.hidden || (node.ariaHidden ?? attr('aria-hidden')) === 'true') return '';
	const label = node.ariaLabel ?? attr('aria-label');
	if (label) return label;
	if (node.tagName === 'IMG') return node.alt ?? '';
	return [node.text, ...node.children.map(accessibleText)].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}
