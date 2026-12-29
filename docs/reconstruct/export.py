"""Export the trained convolutional generator to the bundled Lite runtime."""
import hashlib
import sys
from pathlib import Path

import flatbuffers
import numpy as np
import tflite as tf
from train import layers
from context import branch,taps

if len(sys.argv)!=4:
    sys.exit('Usage: export.py generator.npz output.tflite context.npz')

weights=np.load(sys.argv[1])
target=Path(sys.argv[2])
edge=64
b=flatbuffers.Builder(1024*1024)
tensors,shapes,operators,codes=[],[],[],{}


def table(kind,**fields):
    getattr(tf,kind+'Start')(b)
    for key,value in fields.items():
        getattr(tf,kind+'Add'+key)(b,value)
    return getattr(tf,kind+'End')(b)


def refs(ids):
    b.StartVector(4,len(ids),4)
    for index in reversed(list(ids)):
        b.PrependUOffsetTRelative(index)
    return b.EndVector()


def ints(values):
    return b.CreateNumpyVector(np.array(values,dtype='<i4'))


buffers=[table('Buffer')]


def tensor(name,shape,dtype=tf.TensorType.FLOAT32,values=None):
    idx=0
    if values is not None:
        idx=len(buffers)
        buffers.append(table('Buffer',Data=b.CreateByteVector(values.tobytes())))
    tensors.append(table('Tensor',Name=b.CreateString(name),Shape=ints(shape),Type=dtype,Buffer=idx))
    shapes.append(shape)
    return len(tensors)-1


def op(kind,inputs,shape,options=None,version=1,**params):
    code=getattr(tf.BuiltinOperator,kind)
    if kind not in codes:
        codes[kind]=table('OperatorCode',BuiltinCode=code,DeprecatedBuiltinCode=code,Version=version)
    output=tensor(kind+str(len(operators)),shape)
    fields={}
    if options:
        fields=dict(BuiltinOptionsType=getattr(tf.BuiltinOptions,options),BuiltinOptions=table(options,**params))
    operators.append(table('Operator',OpcodeIndex=list(codes).index(kind),
                           Inputs=ints(inputs),Outputs=ints([output]),**fields))
    return output


def convolution(x,weights,name,kernel,stride,c):
    matrix=weights[name+'.weight'].astype('<f2')
    assert matrix.shape==(c,kernel,kernel,shapes[x][3])
    half=tensor(name+'.weight',matrix.shape,tf.TensorType.FLOAT16,matrix)
    coeff=op('DEQUANTIZE',[half],matrix.shape,version=2)
    bias=tensor(name+'.bias',[c],values=weights[name+'.bias'].astype('<f4'))
    edge=shapes[x][1]//stride
    shape=[1,edge,edge,c]
    x=op('CONV_2D',[x,coeff,bias],shape,'Conv2DOptions',Padding=tf.Padding.SAME,
         StrideW=stride,StrideH=stride,DilationWFactor=1,DilationHFactor=1)
    return x


features=[]
x=tensor('context',[1,edge,edge,4])
for i,(kernel,stride,c,skip) in enumerate(layers):
    name='convs.'+str(i)
    if skip is not None:
        edge*=2
        dims=np.array([edge,edge],dtype='<i4')
        scale=tensor(name+'.size',[2],tf.TensorType.INT32,dims)
        n=shapes[x][3]
        x=op('RESIZE_NEAREST_NEIGHBOR',[x,scale],[1,edge,edge,n],
             'ResizeNearestNeighborOptions',AlignCorners=False,HalfPixelCenters=False)
        n+=shapes[features[skip]][3]
        x=op('CONCATENATION',[x,features[skip]],[1,edge,edge,n],'ConcatenationOptions',Axis=3)
    x=convolution(x,weights,name,kernel,stride,c)
    edge//=stride
    if i<len(layers)-1:
        x=op('LEAKY_RELU',[x],shapes[x],'LeakyReluOptions',Alpha=.15)
    features.append(x)

outputs=[x]
branch_weights=np.load(sys.argv[3])
inputs=[features[i] for i in taps]
channels=sum(shapes[t][3] for t in inputs)
x=op('CONCATENATION',inputs,[1,16,16,channels],'ConcatenationOptions',Axis=3)
for i,(kernel,c) in enumerate(branch):
    x=convolution(x,branch_weights,'convs.'+str(i),kernel,1,c)
    if i<len(branch)-1:
        x=op('LEAKY_RELU',[x],shapes[x],'LeakyReluOptions',Alpha=.15)
outputs.append(x)

graph=table('SubGraph',Name=b.CreateString('Svelo'),Tensors=refs(tensors),
            Inputs=ints([0]),Outputs=ints(outputs),Operators=refs(operators))
model=table('Model',Version=3,OperatorCodes=refs(codes.values()),Subgraphs=refs([graph]),
            Description=b.CreateString('Svelo | Structure generator'),Buffers=refs(buffers))
b.Finish(model,file_identifier=b'TFL3')
target.write_bytes(b.Output())
print(target.name,len(b.Output()),hashlib.sha256(b.Output()).hexdigest())
