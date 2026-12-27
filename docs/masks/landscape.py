"""Expose the last 32-class convolution of Google's DeepLab EdgeTPU S.

The original download runs a resize and argmax after this tensor. Svelo
uses probabilities for soft edges. Stop the graph at this convolution and
point its only output at the quantized scores. Preserve all learned weights.
"""
import hashlib
from pathlib import Path
import struct
import sys

import tflite


def build(original):
    raw = bytearray(original.read_bytes())
    if hashlib.sha256(raw).hexdigest() != 'dc8e72c4e33315940cb6ade10855716b6bd735a5bc828bfd00dfc4f6ee03e46b':
        raise ValueError('Expected default-argmax-s version 1')
    m = tflite.Model.GetRootAsModel(raw, 0)
    g = m.Subgraphs(0)
    output = g.Operators(98).Outputs(0)
    assert g.OperatorsLength() == 110 and g.OutputsLength() == 1 and output == 264
    assert list(g.Tensors(output).ShapeAsNumpy()) == [1, 32, 32, 32]
    # Operator vector length, then the tensor index of subgraph output 0.
    struct.pack_into('<I', raw, g._tab.Vector(g._tab.Offset(10))-4, 99)
    struct.pack_into('<i', raw, g._tab.Vector(g._tab.Offset(8)), output)
    assert g.OperatorsLength() == 99 and g.Outputs(0) == output
    assert hashlib.sha256(raw).hexdigest() == 'b962a76e2484a80d01b718d9b4ab8e73333ffd34cb6ec183a2212b19f9d225bc'
    return raw


if __name__ == '__main__':
    Path(sys.argv[2]).write_bytes(build(Path(sys.argv[1])))
