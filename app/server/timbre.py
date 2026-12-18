"""Optional local PCM-to-PCM worker. No chat text or network credentials."""

import base64
import ctypes as C
import hashlib
import json
import os
import sys
from pathlib import Path

VOICES = dict(
    knight="Uther",
    witch="Maiev",
    ranger="Rexxar",
    herald="Necromancer",
    smith="Muradin",
    stormcaller="Jaina",
    alchemist="Goblins-Gazlowe",
    spearmaiden="Tyrande",
)
PAD = 1280  # 80 ms at 16 kHz, removed after synthesis
RATE = 44100


def verify(root):
    for line in Path(__file__).with_suffix(".sha256").read_text().splitlines():
        digest, name = line.split()
        with (root / name).open("rb") as f:
            if hashlib.file_digest(f, "sha256").hexdigest() != digest:
                raise ValueError("damaged weights")


def reserve(mib):
    if sys.platform == "linux":
        for line in Path("/proc/meminfo").read_text().splitlines():
            if line.startswith("MemAvailable:"):
                if int(line.split()[1]) < mib * 1024:
                    raise MemoryError("voice reserve")
                return


def windows(size):
    # Units of 10 ms. Context on both sides covers the decoder receptive field.
    # Start slightly ahead of playback and avoid a tiny final request.
    i = 0
    while i < size:
        stop = min(size, i + (68 if not i else 54))
        if size - stop <= 8:
            stop = size
        yield max(0, i - 10), min(size, stop + 10), i, stop
        i = stop


class Converter:
    def __init__(self, root):
        global np, rt, pm, resample_poly
        reserve(720)
        verify(root)
        import numpy as np
        import onnxruntime as rt
        import parselmouth as pm
        from scipy.signal import resample_poly

        rt.disable_telemetry_events()
        self.root = root
        self.lib = C.CDLL(str(root / "synth.so"))
        self.lib.synth.argtypes = [
            C.c_int,
            C.POINTER(C.c_void_p),
            C.c_void_p,
            C.c_int,
            C.c_void_p,
        ]
        self.lib.synth.restype = C.c_int
        opt = self.opt = rt.SessionOptions()
        opt.intra_op_num_threads = 2
        opt.inter_op_num_threads = 1
        opt.enable_cpu_mem_arena = False
        opt.enable_mem_pattern = False
        opt.add_session_config_entry("session.intra_op.allow_spinning", "0")
        opt.log_severity_level = 3
        self.content = self.session("cv8.onnx")
        opt.add_session_config_entry("session.disable_prepacking", "1")

    def session(self, file):
        return rt.InferenceSession(
            str(self.root / file),
            sess_options=self.opt,
            providers=["CPUExecutionProvider"],
        )

    def analyze(self, speaker, samples):
        x = resample_poly(samples.astype("float32") / 32768, 160, 441)
        x = np.pad(x, (PAD, PAD + 640), mode="reflect")
        pitch = pm.Sound(x, 16000).to_pitch_ac(
            time_step=0.01, voicing_threshold=0.58, pitch_floor=55, pitch_ceiling=650
        )
        v = self.content.run(None, {"audio": x[None]})[0].repeat(2, axis=1)
        hz = np.interp(
            np.arange(v.shape[1]) / 100,
            pitch.xs(),
            pitch.selected_array["frequency"],
            left=0,
            right=0,
        ).astype("float32")
        hz[hz < 54] = 0
        # The acoustic model uses both Hz and a discrete 1..255 mel index.
        lo, hi = np.log1p(np.array([50, 1100]) / 700)
        bins = np.clip(
            np.rint((np.log1p(hz / 700) - lo) * 254 / (hi - lo) + 1), 1, 255
        ).astype("int64")
        return self.session(speaker + ".ort").run(
            None, dict(v=v, p=bins[None], f=hz[None])
        )

    def decode(self, weights, features, start, end):
        n = end - start
        if not 12 <= n <= 100:
            raise ValueError("block length")
        seq = []
        for x, channels, step in zip(
            features, (512, 256, 128, 64, 32), (1, 10, 100, 200, 400), strict=True
        ):
            part = x[0, :, start * step : end * step].T
            if part.shape != (n * step, channels):
                raise ValueError("feature dimensions")
            seq.append(np.ascontiguousarray(part, dtype="float32"))
        args = (C.c_void_p * 5)(*[x.ctypes.data for x in seq])
        out = np.empty(n * 400, dtype="float32")
        if self.lib.synth(
            n, args, weights.ctypes.data, weights.nbytes, out.ctypes.data
        ):
            raise ValueError("decoder")
        if not np.isfinite(out).all():
            raise ValueError("nonfinite samples")
        return out

    def convert(self, job):
        speaker = VOICES[job["hero"]]
        reserve(460)
        samples = np.frombuffer(
            base64.b64decode(job["audio"], validate=True), dtype="<i2"
        )
        if not RATE // 12 <= len(samples) <= RATE * 30:
            raise ValueError("outside conversion budget")
        weights = np.memmap(
            self.root / (speaker + ".weights"), dtype="float32", mode="r"
        )
        if weights.nbytes != 54555136:
            raise ValueError("decoder size")
        # Bound peak memory even for long numbers and unbroken words. Cut
        # unusually long clauses in the quietest 20 ms between 5 and 7 s.
        while len(samples) > RATE * 8:
            energy = samples[5 * RATE : 7 * RATE].astype("float32") ** 2
            window = RATE // 50
            split = 5 * RATE + int(energy.reshape(-1, window).sum(1).argmin()) * window + window // 2
            yield from self.section(speaker, weights, samples[:split], False)
            samples = samples[split:]
        yield from self.section(speaker, weights, samples, True)

    def section(self, speaker, weights, samples, final):
        features = self.analyze(speaker, samples)
        for start, end, keep, stop in windows(features[0].shape[-1]):
            block = self.decode(weights, features, start, end)
            # Resample with the same overlapping context, then crop to the exact
            # 44.1 kHz timeline. Never resample independently at a seam.
            y = resample_poly(block, 441, 400)
            left = max(8, keep) * 441 - start * 441
            right = min(8 * 441 + len(samples), stop * 441) - start * 441
            if right > left:
                pcm = (np.clip(y[left:right] * 1.1, -0.98, 0.98) * 32767).astype("<i2")
                last = start * 441 + right == 8 * 441 + len(samples)
                yield dict(audio=base64.b64encode(pcm).decode("ascii"), last=last and final)
                if last:
                    return
        raise ValueError("incomplete output")


if __name__ == "__main__":
    os.nice(15)
    worker = Converter(Path(sys.argv[1]).resolve())
    print("ready", flush=True)
    for line in sys.stdin.buffer:
        try:
            for reply in worker.convert(json.loads(line)):
                print(json.dumps(reply, separators=(",", ":")), flush=True)
        except Exception:
            print('{"error":true}', flush=True)
