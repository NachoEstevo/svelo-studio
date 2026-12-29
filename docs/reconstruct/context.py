"""Learn broad surface classes from a frozen generator, including inside holes."""
from functools import partial
from pathlib import Path
import sys
import time

import mlx.core as mx
import mlx.nn as nn
import mlx.optimizers as optim
import numpy as np
from train import Generator
from texture import align

# Two 16-pixel grids, one before the bottleneck and one after upsampling.
taps = [4,13]
branch = [(1,24),(3,24),(3,4)]


class Context(nn.Module):
    def __init__(self):
        super().__init__()
        self.convs = []
        n = 64
        for k,c in branch:
            self.convs.append(nn.Conv2d(n,c,k,1,k//2))
            n = c

    def __call__(self,x):
        for layer in self.convs[:-1]:
            x = nn.leaky_relu(layer(x),.15)
        return self.convs[-1](x)


def objective(model,x,labels,hidden):
    loss = nn.losses.cross_entropy(model(x),labels)
    return (loss*(1+3*hidden)).mean()


def train(root,base,count=5000,batch=48):
    mx.random.seed(179)
    rng = np.random.default_rng(179)
    data = np.load(root/'streets.npz')
    images,labels,masks = data['images'],data['labels'],data['masks']
    net = Generator()
    net.load_weights(str(base))
    model = Context()
    opt = optim.AdamW(learning_rate=optim.cosine_decay(.004,count,end=.00015))
    opt.init(model.trainable_parameters())
    state = [model.state,opt.state]
    loss_grad = nn.value_and_grad(model,objective)
    mx.eval(net.state,state)

    def features(img,mask):
        _,inputs = align(img.astype(mx.float32)/127.5-1,mask)
        maps = net.features(inputs,end=taps[-1]+1)
        return mx.concatenate([maps[i] for i in taps],axis=-1)

    @partial(mx.compile,inputs=state,outputs=state)
    def step(img,mask,target,hidden):
        loss,grad = loss_grad(model,features(img,mask),target,hidden)
        opt.update(model,grad)
        return loss

    def sample(ids,holes,flip=False):
        img = images[ids]
        y = labels[ids]
        m = masks[holes].astype('f')/255
        if flip:
            img,y = img[:,:,::-1],y[:,:,::-1]
        def average(t):
            return t.reshape(len(ids),16,4,16,4,-1).mean((2,4))
        soft = np.stack([average(y==k)[...,0] for k in range(4)],axis=-1).astype('f')
        return mx.array(img.copy()),mx.array(m[...,None]),mx.array(soft),mx.array(average(m)[...,0])

    start = time.time()
    for i in range(1,count+1):
        ids = rng.integers(512,len(images),batch)
        holes = rng.integers(512,len(masks),batch)
        loss = step(*sample(ids,holes,rng.random()<.5))
        mx.eval(loss,state)
        if i%500==0:
            print(i,loss.item(),round(time.time()-start,2),flush=True)
    model.save_weights(str(root/'context.npz'))
    # Only fully hidden 4×4 cells of new scenes and masks count here.
    # This is a synthetic check on MLX weights, before FP16 conversion.
    matrix = np.zeros((4,4),dtype=int)
    for ids in np.arange(512).reshape(-1,32):
        img,m,y,hidden = sample(ids,ids)
        predicted = np.array(model(features(img,m)).argmax(-1))
        keep = np.array(hidden)==1
        np.add.at(matrix,(np.array(y.argmax(-1))[keep],predicted[keep]),1)
    print(matrix)
    print('Hidden accuracy',np.trace(matrix)/matrix.sum(),'majority',matrix.sum(1).max()/matrix.sum())


if __name__=='__main__':
    train(Path(sys.argv[1]),Path(sys.argv[2]))
