"""Rebuild both Night Horde sprite strips and their nearest-neighbor preview with Pillow."""

import tempfile
from math import cos, radians, sin
from pathlib import Path

from PIL import Image, ImageColor

SPRITES = Path(__file__).resolve().parents[1] / 'app/public/sprites'
GROUND = '#1b2420'
ANGLES = (0, 20, 45, 90, 160)
NEAREST = Image.Resampling.NEAREST


def rgba(code):
	return ImageColor.getrgb(code) + (255,)


INK = rgba('#151320')
WOOD = {'w': rgba('#472a29'), 'W': rgba('#9b6244')}
CORDS = [
	{'s': rgba('#80521f'), 'm': rgba('#c99643'), 'h': rgba('#f5d68a')},
	{'s': rgba('#244e34'), 'm': rgba('#2f8548'), 'h': rgba('#76be74')},
]

# One turn, from the lit shoulder down to the underside.
TWIST = (
	'mmmssshhhhhhmmmm',
	'mmmssshhhhhhhhmm',
	'mmmmssshhhhhhhmm',
	'mmmmmssshhhhhmmm',
	'mmmmmmssssmmmmmm',
	'mmmmmmmsssssmmmm',
	'ssssssssssssssss',
	'ssssssssssssssss',
)

# Interior pixels, starting at (8, 7). The two wraps pass under a diagonal cinch.
PEG = (
	'.wwWWWWWww......',
	'wWWWWWWWWWw.....',
	'wWWWwwWWWWw.....',
	'wwWWWWWWwww.....',
	'.WwwwwwwwWw.....',
	'.mmhhhmssshhmm..',
	'smhhhmshhmshhhms',
	'smmmmshhmmssmmms',
	'.sssshmmsmmssss.',
	'.###shmmss#####.',
	'.mmshhmssmhhhmm.',
	'shhshmsshhmmmmms',
	'smmmmmssmmmmmmss',
	'.ssssmmssssssss.',
	'...wsmmsswww....',
	'...Wsswmswww....',
	'...WWwwssWww....',
	'...WWWwwWWww....',
	'....WWWWwWww....',
	'....WWWWwWww....',
	'....WWWWwWwww...',
	'....WWWWwwwww...',
	'.....WwWWwwww...',
	'.....WwWWwwww...',
	'.....WwWWwwww...',
	'.....WWWWwww....',
	'......WWWwww....',
	'......WWWww.....',
	'.......www......',
)


def neighbors(x, y):
	return ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1))


def draw_thread(cord):
	frame = Image.new('RGBA', (64, 16))
	for x in range(64):
		for y in range(2, 14):
			frame.putpixel((x, y), cord[TWIST[y - 4][x % 16]] if 4 <= y < 12 else INK)
	return frame


def draw_peg(cord):
	frame = Image.new('RGBA', (32, 40))
	palette = {**WOOD, **cord, '#': INK}
	pixels = {}
	for y, row in enumerate(PEG, 7):
		assert len(row) == 16, row
		for x, key in enumerate(row, 8):
			if key != '.':
				pixels[x, y] = palette[key]
	for x, y in pixels:
		for neighbor in neighbors(x, y):
			if neighbor not in pixels:
				frame.putpixel(neighbor, INK)
	for point, color in pixels.items():
		frame.putpixel(point, color)
	return frame


def join(frames):
	width, height = frames[0].size
	strip = Image.new('RGBA', (len(frames) * width, height))
	for i, frame in enumerate(frames):
		strip.paste(frame, (i * width, 0))
	return strip


def check_thread(frame, cord):
	assert frame.getbbox() == (0, 2, 64, 14)
	for x in range(64):
		for y in range(2, 14):
			pixel = frame.getpixel((x, y))
			assert pixel in (cord.values() if 4 <= y < 12 else (INK,))
	# Compare across every boundary, including the wrap from column 63 to 0.
	for y in range(16):
		row = [frame.getpixel((x, y)) for x in range(64)]
		assert row == row[16:] + row[:16] and row[-1] == row[0]
		if y == 5:
			assert all(row != row[n:] + row[:n] for n in (1, 2, 4, 8))


def check_peg(frame, cord):
	left, top, right, bottom = frame.getbbox()
	assert left >= 2 and top >= 2 and right <= 30 and bottom <= 38
	assert frame.getpixel((16, 36)) == INK and bottom == 37
	assert frame.getpixel((16, 16)) in cord.values()
	for y in range(top, bottom):
		for x in range(left, right):
			if frame.getpixel((x, y))[3] == 0:
				continue
			if any(frame.getpixel(p)[3] == 0 for p in neighbors(x, y)):
				assert frame.getpixel((x, y)) == INK


def build(name, draw, size, check):
	path = SPRITES / name
	join([draw(cord) for cord in CORDS]).save(path)
	strip = Image.open(path)
	assert strip.mode == 'RGBA' and strip.size == size
	width, height = size[0] // 2, size[1]
	frames = []
	for i, cord in enumerate(CORDS):
		frame = strip.crop((i * width, 0, (i + 1) * width, height))
		colors = {color for _, color in frame.getcolors(width * height)}
		assert {color[3] for color in colors} == {0, 255}
		expected = {INK, *cord.values()}
		if draw == draw_peg:
			expected.update(WOOD.values())
		assert {color for color in colors if color[3]} == expected
		check(frame, cord)
		frames.append(frame)
	recolor = {CORDS[0][key]: CORDS[1][key] for key in CORDS[0]}
	for y in range(height):
		for x in range(width):
			pixel = frames[0].getpixel((x, y))
			assert frames[1].getpixel((x, y)) == recolor.get(pixel, pixel)
	print(name, size, 'visible colors:', len(strip.getcolors()) - 1, 'OK')
	return strip, frames


def half(image):
	return image.resize((image.width // 2, image.height // 2), NEAREST)


def ray(thread, angle):
	# Sample the five tiles together, rotating around the midpoint of the left edge.
	u, v = 2 * cos(radians(angle)), 2 * sin(radians(angle))
	inverse = (u, v, -168 * u - 8 * v, -v, u, 8 + 168 * v - 8 * u)
	image = join([thread] * 5).transform((336, 176), Image.Transform.AFFINE, inverse, NEAREST)
	# Body pixels away from the open ends must never touch transparent ground along an edge.
	left, top, right, bottom = image.getbbox()
	for y in range(top, bottom):
		for x in range(left, right):
			pixel = image.getpixel((x, y))
			if not pixel[3] or pixel == INK:
				continue
			distance = (x - 167.5) * u + (y - 7.5) * v
			if 2 < distance < 318:
				assert all(image.getpixel(p)[3] == 255 for p in neighbors(x, y)), (angle, x, y)
	return image


def preview(threads, pegs):
	canvas = Image.new('RGB', (1008, 360), GROUND)

	def place(image, x, y):
		canvas.paste(image, (x, y), image)

	for strip, x, y in ((threads[0], 16, 18), (pegs[0], 144, 90)):
		place(strip.resize((strip.width * 4, strip.height * 4), NEAREST), x, y)
	ghoul = half(Image.open(SPRITES / 'ghoul.png').convert('RGBA').crop((0, 0, 64, 64)))
	for i, (thread, peg) in enumerate(zip(threads[1], pegs[1])):
		offset = 232 * i
		origins = ((568, 40), (568, 85), (568, 150), (736, 162), (718, 275))
		for angle, (x, y) in zip(ANGLES, origins):
			place(ray(thread, angle), x + offset - 168, y - 8)
			place(half(peg), x + offset - 8, y - 8)
		place(ghoul, 724 + offset, 24)
		place(ghoul, 677 + offset, 200)

		x, y = 64 + i * 256, 298
		for dx, dy in ((73, -9), (114, -6), (97, 8)):
			place(ghoul, x + dx - 16, y + dy - 16)
		place(half(join([thread] * 5)), x, y - 4)
		place(half(peg), x - 8, y - 8)
	canvas.save(Path(tempfile.gettempdir()) / 'thread710_preview.png')


if __name__ == '__main__':
	threads = build('thread.png', draw_thread, (128, 16), check_thread)
	pegs = build('thread_peg.png', draw_peg, (64, 40), check_peg)
	preview(threads, pegs)
	print('Preview: 5 joined tiles, both colors, outline OK at', ANGLES)
