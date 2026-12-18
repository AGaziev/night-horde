import sys

import torch
from export import model


class Front(torch.nn.Module):
    def __init__(self, m):
        super().__init__()
        self.m = m

    def forward(self, v, p, f):
        m = self.m
        g = m.emb_g(torch.LongTensor([0])).unsqueeze(-1)
        a, l, mask = m.enc_p(v, p, torch._shape_as_tensor(v)[1:2])
        z = (
            m.flow(
                (a + torch.exp(l) * torch.randn_like(a) * 0.66666) * mask,
                mask,
                g=g,
                reverse=True,
            )
            * mask
        )
        d = m.dec
        source = d.m_source(f, d.upp)[0].transpose(1, 2)
        x = d.conv_pre(z) + d.cond(g)
        return x, *[c(source) for c in d.noise_convs]


for name in sys.argv[1:]:
    w = Front(model(name)).eval()
    t = 70
    ins = (
        torch.randn(1, t, 768),
        torch.ones(1, t, dtype=torch.long) * 75,
        torch.ones(1, t) * 110.0,
    )
    torch.onnx.export(
        w,
        ins,
        name + ".front",
        opset_version=17,
        dynamo=False,
        input_names=["v", "p", "f"],
        output_names=["x", "a", "b", "c", "d"],
        dynamic_axes={
            "v": {1: "t"},
            "p": {1: "t"},
            "f": {1: "t"},
            **{x: {2: "len" + x} for x in "xabcd"},
        },
    )
    d = w.m.dec

    def pack(l):
        return [
            l.weight.detach().numpy().transpose(2, 1, 0).copy(),
            l.bias.detach().numpy().copy(),
        ]

    with open(name + ".weights", "wb") as file:
        for i, u in enumerate(d.ups):
            for a in pack(u):
                a.tofile(file)
            for res in d.resblocks[i * 3 : i * 3 + 3]:
                for c1, c2 in zip(res.convs1, res.convs2):
                    for a in pack(c1) + pack(c2):
                        a.tofile(file)
        d.conv_post.weight.detach().numpy().transpose(2, 1, 0).copy().tofile(file)
