#!/usr/bin/env python3
"""Quantiza uma voz Piper (.onnx fp32) para int8 dinâmico.

Uso:
    pip install onnxruntime onnx
    python quantize_piper.py <voz-fp32.onnx> <voz-int8.onnx>

A voz distribuída com a app (public/tts/pt_BR-faber-medium.int8.onnx) foi
gerada a partir de rhasspy/piper-voices pt_BR-faber-medium.onnx
(SHA-256 do fp32: 75e913eb463db0b6ac7ddf68d3e4c9ac19ace36dc3b710a81039b448352b8ffc),
resultando em ~18,6 MB (de 63,2 MB). O SHA-256 do int8 gerado está em
src/lib/voice/piperEngine.ts (PIPER_VOICES) e é verificado no cliente.
"""
import argparse
import hashlib
import sys


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", help="Modelo Piper .onnx (fp32)")
    parser.add_argument("dest", help="Modelo .onnx quantizado (int8)")
    args = parser.parse_args()

    try:
        from onnxruntime.quantization import QuantType, quantize_dynamic
    except ImportError:
        print("onnxruntime em falta: pip install onnxruntime onnx", file=sys.stderr)
        return 1

    quantize_dynamic(args.source, args.dest, weight_type=QuantType.QInt8)

    digest = hashlib.sha256()
    with open(args.dest, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            digest.update(chunk)
    print(f"{args.dest}\nsha256: {digest.hexdigest()}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
