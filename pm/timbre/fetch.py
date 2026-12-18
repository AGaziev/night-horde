import concurrent.futures
import hashlib
import io
import json
import pathlib
import sys
import zipfile
from urllib.request import urlopen


def get(sp):
    try:
        cv = sp == "cv"
        repo = "https://huggingface.co/" + (
            "Yasuo414/ContentVec-ONNX" if cv else "Warlock700/" + sp
        )
        a = json.load(urlopen(repo.replace(".co/", ".co/api/models/") + "/tree/main"))
        f = next(
            t
            for t in a
            if (
                t["path"] == "contentvec_756.onnx" if cv else t["path"].endswith(".zip")
            )
        )
        assert f["size"] < 400000000
        buf = urlopen(repo + "/resolve/main/" + f["path"], timeout=120).read(
            f["size"] + 1
        )
        assert hashlib.sha256(buf).hexdigest() == f["lfs"]["oid"]
        if cv:
            pathlib.Path("cv.onnx").write_bytes(buf)
        else:
            z = zipfile.ZipFile(io.BytesIO(buf))
            m = next(
                x
                for x in z.infolist()
                if x.filename.endswith(".pth") and x.file_size < 145000000
            )
            pathlib.Path(sp + ".pth").write_bytes(z.read(m))
        print(sp, "verified", flush=True)
    except Exception as e:
        print(sp, type(e).__name__, str(e)[:70])


with concurrent.futures.ThreadPoolExecutor(3) as pool:
    list(pool.map(get, sys.argv[1:]))
