"""Draw the four downed-hero poses. Run with Python 3 and Pillow."""

import tempfile
from pathlib import Path

from PIL import Image, ImageColor

SPRITES = Path(__file__).resolve().parents[1] / "app/public/sprites"
CELL = (48, 80)
PIVOT = (24, 78)
PALETTE = {
	"#": "151320", "w": "f6f2e7", "s": "c5cfdb", "r": "d33b4d", "d": "571c23",
	"b": "472a29", "t": "9b6244", "g": "80521f", "G": "c99643",
}
COLORS = {key: ImageColor.getrgb("#" + value) + (255,) for key, value in PALETTE.items()}
# Direction, board centre height, downward displacement of the fist.
POSES = ((-1, 20, 1), (0, 18, 0), (1, 20, 1), (0, 22, 4))

# The thumb crosses the shaft. The bottom of the cuff stays at the pivot.
FIST = (
	".......GGGGg..",
	"..GGG.GGGGGGg.",
	".GGGGGg.ggggg.",
	".GGggGGg###g..",
	"GGGggg#gGGGGg.",
	"GGGgg##GGGGGgg",
	"gGGgg#ggggggg.",
	"gGGGgg####gg..",
	".gGGgggGGGGGg.",
	"..gggggggggg..",
	"...gggggggg...",
)
CUFF = (
	"..##########..",
	".GGGGGGGGGGGg.",
	".gGGGgggggGGg.",
	"..gggggggggg..",
	"...gGGggggg...",
)


def stamp(pixels, rows, left, top):
	for y, row in enumerate(rows, top):
		for x, key in enumerate(row, left):
			if key != ".":
				pixels[x, y] = key


def board():
	wood = {}
	for y in range(-13, 13):
		for x in range(-16, 16):
			wood[x, y] = "s" if y >= 11 or x == 15 else "w"

	# Uneven board ends, two joints and a few exposed nail heads.
	stamp(wood, ("sswww", "wwsww", "ws#sw", "wwsww"), -16, -13)
	stamp(wood, ("ws#s", "wwsw"), 11, -10)
	stamp(wood, ("wwsswwww", "sssssssw"), -16, -6)
	stamp(wood, ("wwwsssss",), 8, -5)
	stamp(wood, ("ssssww",), -16, 4)
	stamp(wood, ("wwssssss", "wwwwwwss"), 8, 4)
	stamp(wood, ("ws#sw", "wwsww"), -16, 7)
	stamp(wood, ("ws#s", "wwsw"), 11, 8)
	for y, left, right in (
		(-13, -14, 6), (-12, -15, 14), (-11, -15, 15), (-10, -15, 16),
		(-9, -15, 16), (-8, -15, 16), (-5, -14, 15),
		(-4, -15, 16), (4, -16, 14), (5, -15, 15), (9, -16, 15), (10, -15, 15),
		(11, -15, 14), (12, -12, 13),
	):
		for x in range(-16, 16):
			if not left <= x < right:
				del wood[x, y]

	return wood


def cross():
	paint = {}
	for y in range(-10, 10):
		for x in range(-10, 10):
			if -4 <= x < 4 or -4 <= y < 4:
				paint[x, y + 1] = "d"
				paint[x, y] = "r"
	return paint


def draw_pose(direction, height, drop):
	px, py = PIVOT
	pixels = {}
	for y in range(height, 71 + drop):
		x = px + direction * ((70 + drop - y + 6) // 13)
		row = "ttbb" if y - drop in (41, 42, 56) else "tttb"
		if y < height + 16:
			row = "bbbb"
		stamp(pixels, (row,), x - 2, y)

	# Two integer shears keep every painted pixel and avoid holes at the corners.
	for (u, v), key in board().items():
		dy = v + direction * (u // 8)
		dx = u - direction * (dy // 9)
		pixels[px + direction * 4 + dx, height + dy] = key

	# Place the steps between nearest-neighbour samples at half size.
	for (u, v), key in cross().items():
		dy = v + int(direction * (2 * u + 1) > 0)
		dx = u + int(direction * (2 * dy + 1) < 0)
		pixels[px + direction * 4 + dx, height + dy] = key

	fist = FIST if drop < 4 else FIST[:-2]
	stamp(pixels, fist, px - 7, py - 17 + drop)
	cuff_top = py - 17 + drop + len(fist)
	stamp(pixels, CUFF[:py - 1 - cuff_top], px - 7, cuff_top)

	frame = Image.new("RGBA", CELL)
	for x, y in pixels:
		for point in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
			if point not in pixels:
				frame.putpixel(point, COLORS["#"])
	for point, key in pixels.items():
		frame.putpixel(point, COLORS[key])
	return frame


def check(frame):
	assert {rgba for _, rgba in frame.getcolors()} == set(COLORS.values()) | {(0, 0, 0, 0)}
	left, top, right, bottom = frame.getbbox()
	margins = left, top, CELL[0] - right, CELL[1] - bottom
	assert min(margins) >= 2, margins
	assert bottom == PIVOT[1] and frame.getpixel((PIVOT[0], bottom - 1)) == COLORS["#"]
	print("Margins (L T R B):", *margins)


def preview(strip):
	nearest = Image.Resampling.NEAREST
	result = Image.new("RGB", (960, 352), "#1b2420")
	large = strip.resize((768, 320), nearest)
	small = strip.resize((96, 40), nearest)
	with Image.open(SPRITES / "ghoul.png") as sheet:
		ghoul = sheet.crop((0, 0, 64, 64)).resize((32, 32), nearest)
	for image, position in ((large, (16, 16)), (small, (808, 156)), (ghoul, (912, 164))):
		result.paste(image, position, image)
	result.save(Path(tempfile.gettempdir()) / "down_sign_preview.png")


if __name__ == "__main__":
	strip = Image.new("RGBA", (CELL[0] * len(POSES), CELL[1]))
	for index, pose in enumerate(POSES):
		frame = draw_pose(*pose)
		check(frame)
		strip.paste(frame, (index * CELL[0], 0))
	strip.save(SPRITES / "down_sign.png")
	preview(strip)
