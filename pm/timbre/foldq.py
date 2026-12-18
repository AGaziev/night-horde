from onnxruntime.quantization import QuantType, quantize_dynamic

quantize_dynamic(
    "fold.onnx",
    "cv8.onnx",
    per_channel=True,
    weight_type=QuantType.QInt8,
    op_types_to_quantize=["MatMul", "Gemm"],
)
