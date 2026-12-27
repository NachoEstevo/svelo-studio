"""Convert the pinned SkySeg U²-Net small demo to the studio's TFLite runtime.

See assets/subject/NOTICE. Build tool only. Inputs are the original NCNN graph
and binary. Keep trained FP16 coefficients and the fused probability output.
"""
import hashlib
import sys
from pathlib import Path

import flatbuffers
import numpy as np
import tflite as tf

root = Path(sys.argv[1])
target = Path(sys.argv[2])
side = int(sys.argv[3]) if len(sys.argv) > 3 else 256
if side < 128 or side % 32:
    raise ValueError('Input edge must be a multiple of 32, at least 128.')


def read(extension, sha):
    data = (root / ('skysegsmall_sim-opt-fp16.' + extension)).read_bytes()
    if hashlib.sha256(data).hexdigest() != sha:
        raise ValueError('Unexpected NCNN ' + extension)
    return data


graph = read('param', '7af3523130445db42d94503558c08ce991932f843b92e4e921c99d732768895e')
weights = read('bin', 'ff1e18f71dc0a0cf8a56b634c59f68d296deffd015cbed27a6d5e302f991faf2')
b = flatbuffers.Builder(2**22)
tensors, shapes, operators, codes, features = [], [], [], {}, {}


def table(key, **fields):
    getattr(tf, key+'Start')(b)
    for field, value in fields.items():
        getattr(tf, key+'Add'+field)(b, value)
    return getattr(tf, key+'End')(b)


def refs(offsets):
    b.StartVector(4, len(offsets), 4)
    for value in reversed(list(offsets)):
        b.PrependUOffsetTRelative(value)
    return b.EndVector()


def ints(values):
    return b.CreateNumpyVector(np.asarray(values, dtype='<i4'))


buffers = [table('Buffer')]


def tensor(name, shape, kind=tf.TensorType.FLOAT32, data=None):
    index = 0
    if data is not None:
        index = len(buffers)
        buffers.append(table('Buffer', Data=b.CreateByteVector(data.tobytes())))
    tensors.append(table('Tensor', Name=b.CreateString(name), Shape=ints(shape), Type=kind, Buffer=index))
    shapes.append(shape)
    return len(tensors) - 1


def operation(name, op, inputs, shape, options=None, version=1, **args):
    opcode = getattr(tf.BuiltinOperator, op)
    if op not in codes:
        codes[op] = table('OperatorCode', BuiltinCode=opcode, DeprecatedBuiltinCode=opcode, Version=version)
    output = tensor(name, shape)
    fields = {}
    if options:
        fields = dict(BuiltinOptionsType=getattr(tf.BuiltinOptions, options), BuiltinOptions=table(options, **args))
    operators.append(table('Operator', OpcodeIndex=list(codes).index(op),
                           Inputs=ints(inputs), Outputs=ints([output]), **fields))
    return output


def conv(name, src, p, offset):
    height, width, channels = shapes[src][1:]
    count, kernel = p[0], p[1]
    dilation = p.get(2, 1)
    assert p[6] == count*kernel*kernel*channels and p[5] == 1
    assert weights[offset:offset+4] == bytes.fromhex('476b3001')
    kernel_data = np.frombuffer(weights, '<f2', p[6], offset+4)
    # NCNN OIHW to LiteRT OHWI.
    matrix = kernel_data.reshape(count, channels, kernel, kernel).transpose(0, 2, 3, 1)
    packed = tensor(name+'_fp16', matrix.shape, tf.TensorType.FLOAT16, matrix)
    coeffs = operation(name+'_filter', 'DEQUANTIZE', [packed], matrix.shape, version=2)
    offset += 4 + kernel_data.nbytes
    bias = np.frombuffer(weights, '<f4', count, offset)
    terms = tensor(name+'_bias', bias.shape, data=bias)
    dims = [1, height, width, count]
    out = operation(name, 'CONV_2D', [src, coeffs, terms], dims, 'Conv2DOptions',
                    Padding=tf.Padding.SAME, StrideW=1, StrideH=1,
                    DilationWFactor=dilation, DilationHFactor=dilation,
                    FusedActivationFunction=tf.ActivationFunctionType.RELU if p.get(9) == 1 else 0)
    if p.get(9) == 4:
        out = operation('sky', 'LOGISTIC', [out], dims)
    return out, offset+bias.nbytes


at = 0
for line in graph.decode().splitlines()[2:]:
    kind, name, n, m, *parts = line.split()
    n, m = int(n), int(m)
    args = [features[key] for key in parts[:n]]
    destinations = parts[n:n+m]
    params = dict(tuple(map(int, kv.split('='))) for kv in parts[n+m:])
    if kind == 'Input':
        output = tensor('image', [1, side, side, 3])
    elif kind == 'Split':
        output = args[0]
    elif kind == 'Convolution':
        output, at = conv(name, args[0], params, at)
    elif kind == 'BinaryOp':
        assert name.startswith('Add') and shapes[args[0]] == shapes[args[1]]
        output = operation(name, 'ADD', args, shapes[args[0]], 'AddOptions')
    elif kind == 'Concat':
        dims = [*shapes[args[0]][:3], sum(shapes[i][3] for i in args)]
        assert all(shapes[i][:3] == dims[:3] for i in args)
        output = operation(name, 'CONCATENATION', args, dims, 'ConcatenationOptions', Axis=3)
    elif kind == 'Pooling':
        _, height, width, depth = shapes[args[0]]
        output = operation(name, 'MAX_POOL_2D', args, [1, height//2, width//2, depth], 'Pool2DOptions',
                           Padding=tf.Padding.VALID, StrideW=2, StrideH=2, FilterWidth=2, FilterHeight=2)
    elif kind == 'Interp':
        edge = params[3]*side//384
        scale = tensor(name+'_size', [2], tf.TensorType.INT32, np.array([edge, edge], dtype='<i4'))
        output = operation(name, 'RESIZE_BILINEAR', args+[scale], [1, edge, edge, shapes[args[0]][3]],
                           'ResizeBilinearOptions', version=3, AlignCorners=False, HalfPixelCenters=True)
    else:
        raise ValueError(kind)
    for key in destinations:
        features[key] = output
    # The author's demo reads the combined result. Drop six training heads.
    if '1959' in features:
        break

assert at == len(weights) and shapes[output] == [1, side, side, 1]
subgraph = table('SubGraph', Name=b.CreateString('SkySeg'), Tensors=refs(tensors),
                 Inputs=ints([0]), Outputs=ints([output]), Operators=refs(operators))
model = table('Model', Version=3, OperatorCodes=refs(codes.values()), Subgraphs=refs([subgraph]),
              Description=b.CreateString('SkySeg small | xiongzhu666 | MIT'), Buffers=refs(buffers))
b.Finish(model, file_identifier=b'TFL3')
target.write_bytes(b.Output())
print(target.name, len(b.Output()), hashlib.sha256(b.Output()).hexdigest())
