"""One resident Silero CIS Base worker. Only the server writes to stdin."""
import base64
import contextlib
import hashlib
import json
from pathlib import Path
import re
import sys
import unicodedata

MODEL_SHA256 = "ba41b18f6a707ad93605a162998865e7c087153d2e010a26dd02229dab0e672a"
PROFILES = {
    "knight": ("ru_dmitriy", "low"),
    "witch": ("ru_kermen", "low"),
    "ranger": ("ru_roman", "medium"),
    "herald": ("ru_eduard", "low"),
    "smith": ("ru_bogdan", "low"),
    "stormcaller": ("ru_vika", "medium"),
    "alchemist": ("ru_marat", "high"),
    "spearmaiden": ("ru_karina", "medium"),
}

# CIS Base lacks an accentor. Only server-owned words may supply '+' stress.
STRESS = {word.replace("+", ""): word for word in """
    прив+ет спас+ибо пок+а гот+ов гот+ова гот+овы подожд+ите мен+я теб+я
    ид+у ид+ите бег+у бег+ите беж+им держ+у держ+ись помог+и помог+ите
    сл+ева спр+ава вперед+и сз+ади нав+ерх вн+из сюд+а туд+а наз+ад
    мост+а мост+у б+ашни б+ашне прох+од щит+ы орд+а вл+адыка волн+а
    здор+овье з+елье топ+ор уд+арит м+олния сейч+ас ск+оро вм+есте
    т+ише +уши зн+аю он+и тр+ое счит+ается сл+ышите зн+ачит жив+ы
    подст+авь попр+авим тр+огай в+ыяснил почем+у он+о шип+ит захож+у
    спин+ы моем+у зн+аку т+оже полож+у +этой ш+агу уж+е вод+ы
    собир+аемся встреч+аемся выход+ите прикр+ойте атак+уем
""".split()}
LATIN = str.maketrans(dict(zip("abcdefghijklmnopqrstuvwxyz", [
    "а", "б", "к", "д", "е", "ф", "г", "х", "и", "дж", "к", "л", "м",
    "н", "о", "п", "к", "р", "с", "т", "у", "в", "в", "кс", "и", "з",
])))
ABBREVIATIONS = {"hp": "хэ пэ", "xp": "икс пэ", "gg": "джи джи", "ok": "ок+ей"}
ONES = """
    ноль од+ин два три чет+ыре пять шесть семь в+осемь д+евять д+есять
    од+иннадцать двен+адцать трин+адцать чет+ырнадцать пятн+адцать
    шестн+адцать семн+адцать восемн+адцать девятн+адцать
""".split()
TENS = ["", "", "дв+адцать", "тр+идцать", "с+орок", "пятьдес+ят", "шестьдес+ят", "с+емьдесят", "в+осемьдесят", "девян+осто"]
HUNDREDS = ["", "сто", "дв+ести", "тр+иста", "чет+ыреста", "пятьс+от", "шестьс+от", "семьс+от", "восемьс+от", "девятьс+от"]


def number(digits):
    if len(digits) > 3 or digits.startswith("0"):
        return " ".join(ONES[int(ch)] for ch in digits)
    hundreds, rest = divmod(int(digits), 100)
    words = [HUNDREDS[hundreds]]
    if rest >= 20:
        tens, rest = divmod(rest, 10)
        words.append(TENS[tens])
    if rest:
        words.append(ONES[rest])
    return " ".join(filter(None, words))


def normalize(text):
    # Rebuild from plain tokens. No XML delimiters, phoneme markers or control
    # characters from chat can become part of the SSML template.
    words = []
    for token in re.findall(r"[а-яё]+|[a-z]+|[0-9]+|[.,!?…:;-]", unicodedata.normalize("NFC", text).lower()):
        if token.isdigit():
            words.append(number(token))
        elif token.isascii() and token.isalpha():
            words.append(ABBREVIATIONS.get(token, token.translate(LATIN)))
        elif token.isalpha():
            words.append(STRESS.get(token, token))
        elif words:
            words[-1] += token
    phrase = " ".join(words).rstrip(",;:-")
    # Bound expansion of digit strings before handing text to the model.
    if not phrase or len(phrase) > 240:
        raise ValueError("unspeakable phrase")
    return phrase if phrase.endswith((".", "!", "?", "…")) else phrase + "."


def load_model(directory):
    with (directory / "base.pt").open("rb") as model:
        # A torch package contains executable code. Verify the opened file before unpickling.
        digest = hashlib.sha256()
        for block in iter(lambda: model.read(1024 * 1024), b""):
            digest.update(block)
        if digest.hexdigest() != MODEL_SHA256:
            raise ValueError("invalid model checksum")
        model.seek(0)
        import torch
        torch.set_num_threads(1)
        torch.set_num_interop_threads(1)
        torch.manual_seed(42)
        return torch.package.PackageImporter(model).load_pickle("tts_models", "model")


def speak(model, hero, text):
    import numpy as np
    speaker, pitch = PROFILES[hero]
    ssml = f'<speak><prosody pitch="{pitch}">{normalize(text)}</prosody></speak>'
    samples = model.apply_tts(ssml_text=ssml, speaker=speaker, sample_rate=24000).numpy()
    if not 0 < len(samples) <= 30 * 24000 or not np.isfinite(samples).all():
        raise ValueError("invalid audio")
    samples = samples - np.mean(samples)
    active = np.flatnonzero(abs(samples) > .007)
    if not active.size:
        raise ValueError("silent audio")
    samples = samples[max(0, active[0] - 1400):active[-1] + 2400]
    samples *= min(.92 / np.max(abs(samples)), .103 / np.std(samples))
    # Keep the existing browser protocol (mono PCM16 LE, 44.1 kHz).
    positions = np.arange(round(len(samples) * 44100 / 24000)) * (24000 / 44100)
    pcm = np.interp(positions, np.arange(len(samples)), samples)
    return (pcm * 32767).astype("<i2").tobytes()


def serve(output):
    model = load_model(Path(sys.argv[1]))
    speak(model, "knight", "Готов.")
    output.write(b"ready\n")
    for line in sys.stdin.buffer:
        try:
            job = json.loads(line)
            reply = base64.b64encode(speak(model, job["hero"], job["text"]))
        except Exception:
            # One malformed phrase must not reset other rooms or expose chat text.
            reply = b"error"
        output.write(reply + b"\n")


if __name__ == "__main__":
    protocol = sys.stdout.buffer
    with contextlib.redirect_stdout(sys.stderr):
        serve(protocol)
