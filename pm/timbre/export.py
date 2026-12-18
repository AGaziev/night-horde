import torch
from rvc_python.lib.infer_pack.models import SynthesizerTrnMs768NSFsid

torch.set_num_threads(1)
torch.set_num_interop_threads(1)


def model(name):
    a = torch.load(name + ".pth", weights_only=True, map_location="cpu")
    conf = a["config"]
    sr = conf[-1]
    assert a["version"] == "v2" and a["f0"] and sr == 40000
    m = SynthesizerTrnMs768NSFsid(*conf, is_half=False)
    del m.enc_q
    res = m.load_state_dict(a["weight"], strict=False)
    assert not res.missing_keys
    m.eval()
    m.dec.remove_weight_norm()
    m.flow.remove_weight_norm()
    return m
