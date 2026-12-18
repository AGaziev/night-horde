import importlib.util
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location(
    "timbre", Path(__file__).with_name("timbre.py")
)
worker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(worker)


class VoiceTest(unittest.TestCase):
    def test_pieces(self):
        for size in (20, 66, 67, 68, 76, 80, 107, 118, 125, 126, 201, 611):
            cursor = 0
            for start, end, keep, stop in worker.windows(size):
                self.assertLessEqual(0, start)
                self.assertLessEqual(end, size)
                self.assertGreaterEqual(end - start, 12)
                self.assertTrue(start <= keep < stop <= end)
                self.assertEqual(cursor, keep)
                cursor = stop
            self.assertEqual(cursor, size)

    def test_integrity(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            (root / "cv8.onnx").write_bytes(b"wrong")
            with self.assertRaises((ValueError, FileNotFoundError)):
                worker.verify(root)

    def test_profiles(self):
        self.assertEqual(len(set(worker.VOICES.values())), 8)
        self.assertEqual(worker.VOICES["smith"], "Muradin")
        self.assertEqual(worker.VOICES["stormcaller"], "Jaina")
        files = {
            f"{name}.{ext}"
            for name in worker.VOICES.values()
            for ext in ("ort", "weights")
        }
        files.add("cv8.onnx")
        self.assertEqual(
            files,
            {
                line.split()[1]
                for line in Path(worker.__file__)
                .with_suffix(".sha256")
                .read_text()
                .splitlines()
            },
        )


if __name__ == "__main__":
    unittest.main()
