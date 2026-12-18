import onnx
from onnx import numpy_helper as nh

m = onnx.load("cv.onnx")
init = {x.name: x for x in m.graph.initializer}
for n in list(m.graph.node):
    if n.op_type != "Transpose" or n.input[0] not in init:
        continue
    a = init[n.input[0]]
    assert len(a.dims) == 2
    m.graph.initializer.append(nh.from_array(nh.to_array(a).T.copy(), n.output[0]))
    m.graph.node.remove(n)
    m.graph.initializer.remove(a)
onnx.save(m, "fold.onnx")
