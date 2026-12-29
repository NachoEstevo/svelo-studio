"""Train the small masked generator on synthetic streets with MLX."""
from functools import partial
import sys
import time
from pathlib import Path

import numpy as np
import mlx.core as mx
import mlx.nn as nn
import mlx.optimizers as optim

# k, stride, filters, skip connection (index of the earlier feature map).
# Padding 1 for both the centered and even stride-two layers.
layers = [
    (3,1,16,None), (4,2,24,None), (3,1,24,None), (4,2,32,None),
    (3,1,32,None), (4,2,48,None), (3,1,48,None), (4,2,64,None),
    (3,1,64,None), (3,1,64,None), (3,1,48,6), (3,1,48,None),
    (3,1,32,4), (3,1,32,None), (3,1,24,2), (3,1,24,None),
    (3,1,16,0), (3,1,3,None)
]


class Generator(nn.Module):
    def __init__(self):
        super().__init__()
        self.convs=[]
        self.up=nn.Upsample(2)
        n=4
        for k,s,c,skip in layers:
            if skip is not None:
                n+=layers[skip][2]
            self.convs.append(nn.Conv2d(n,c,k,s,1))
            n=c

    def features(self,x,end=len(layers)):
        features=[]
        for i,conv in enumerate(self.convs[:end]):
            skip=layers[i][3]
            if skip is not None:
                x=mx.concatenate([self.up(x),features[skip]],axis=-1)
            x=conv(x)
            if i<len(layers)-1:
                x=nn.leaky_relu(x,.15)
            features.append(x)
        return features

    def __call__(self,x):
        return self.features(x)[-1]


def loss(net,img,mask):
    known=1-mask
    num=known.sum((1,2),keepdims=True)
    mean=(img*known).sum((1,2),keepdims=True)/num
    rgb=img-mean
    scale=mx.sqrt((rgb*rgb*known).sum((1,2,3),keepdims=True)/(3*num)+.025)
    rgb=rgb/scale
    prediction=net(mx.concatenate([known-.5,rgb*known],axis=-1))
    delta=prediction-rgb
    l1=mx.mean(mx.abs(delta)*(mask+.025))
    masked=delta*mask
    error_y=masked[:,1:]-masked[:,:-1]
    error_x=masked[:,:,1:]-masked[:,:,:-1]
    return l1+.17*(mx.mean(mx.abs(error_x))+mx.mean(mx.abs(error_y)))


def train(root,count,batch):
    rng=np.random.default_rng(420)
    mx.random.seed(420)
    source=np.concatenate([np.load(root/f'frames{k}.npy') for k in range(6)])
    masks=np.load(root/'holes.npy')
    model=Generator()
    opt=optim.AdamW(learning_rate=optim.cosine_decay(.0012,count,end=.00007))
    opt.init(model.trainable_parameters())
    state=[model.state,opt.state]
    loss_grad=nn.value_and_grad(model,loss)
    mx.eval(state)

    @partial(mx.compile,inputs=state,outputs=state)
    def step(img,mask):
        val,grad=loss_grad(model,img.astype(mx.float32)/127.5-1,mask.astype(mx.float32)/255)
        grad,_=optim.clip_grad_norm(grad,1)
        opt.update(model,grad)
        return val

    t=time.time()
    total=0
    for i in range(1,count+1):
        x,y=rng.integers(0,33,size=2)
        img=source[rng.integers(0,len(source),size=batch),y:y+64,x:x+64,:]
        mask=masks[rng.integers(0,len(masks),size=batch),:,:,None]
        if rng.random()<.5:
            img=img[:,::-1]
        if rng.random()<.5:
            img=img[:,:,::-1]
        if rng.random()<.25:
            img=img.transpose(0,2,1,3)
        if rng.random()<.2:
            mask=mask.transpose(0,2,1,3)
        val=step(mx.array(np.ascontiguousarray(img)),mx.array(np.ascontiguousarray(mask)))
        mx.eval(state,val)
        total+=val.item()
        if i%100==0:
            print(i,round(total/100,6),round(time.time()-t,2),flush=True)
            total=0
        if i%500==0 or i==count:
            model.save_weights(str(root/f'net{i}.npz'))


if __name__=='__main__':
    train(Path(sys.argv[1]),int(sys.argv[2]),int(sys.argv[3]))
