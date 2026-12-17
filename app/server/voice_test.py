"""Standard library checks for CI, without downloading Python packages or weights."""
from pathlib import Path
import runpy
import tempfile
import unittest

voice = runpy.run_path(str(Path(__file__).with_name("voice.py")))
normalize = voice["normalize"]


class VoiceTest(unittest.TestCase):
    def test_audition(self):
        self.assertEqual(voice["PROFILES"], {
            "knight": ("ru_dmitriy", "low"), "witch": ("ru_kermen", "low"),
            "ranger": ("ru_roman", "medium"), "herald": ("ru_eduard", "low"),
            "smith": ("ru_bogdan", "low"), "stormcaller": ("ru_vika", "medium"),
            "alchemist": ("ru_marat", "high"), "spearmaiden": ("ru_karina", "medium"),
        })

    def test_plain_text(self):
        self.assertEqual(normalize("ПоДоЖдиТЕ, я тоже положу свёрток"),
                         "подожд+ите, я т+оже полож+у свёрток.")
        self.assertEqual(normalize("Щиты в ряд!"), "щит+ы в ряд!")
        self.assertEqual(normalize("У меня 25 HP!"), "у мен+я дв+адцать пять хэ пэ!")
        self.assertEqual(normalize("Alex 007"), "алекс ноль ноль семь.")
        self.assertEqual(normalize("100 101"), "сто сто од+ин.")
        self.assertRegex(normalize('"</prosody><break time="5s"/> & [[+]] 🔔'),
                         r"^[а-яё+ .,!?…:;-]+$")
        for text in ["", "🔥", "?", "8" * 200]:
            with self.assertRaises(ValueError):
                normalize(text)

    def test_checksum_before_loading(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            (directory / "base.pt").write_bytes(b"not a trusted model")
            with self.assertRaisesRegex(ValueError, "checksum"):
                voice["load_model"](directory)


if __name__ == "__main__":
    unittest.main()
