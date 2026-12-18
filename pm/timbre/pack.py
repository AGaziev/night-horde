"""Optimise each vocal front end once, before transferring it to the server."""

import sys

import onnxruntime as rt

opt = rt.SessionOptions()
opt.intra_op_num_threads = opt.inter_op_num_threads = 1
opt.enable_cpu_mem_arena = opt.enable_mem_pattern = False
opt.add_session_config_entry("session.intra_op.allow_spinning", "0")
opt.log_severity_level = 3
for name in sys.argv[1:]:
    opt.optimized_model_filepath = name + ".ort"
    rt.InferenceSession(
        name + ".front", sess_options=opt, providers=["CPUExecutionProvider"]
    )
