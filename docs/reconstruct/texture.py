"""Fine-tune the structure generator against a local patch discriminator."""
from functools import partial
from pathlib import Path
import sys
import time

import mlx.core as mx
import mlx.nn as nn
import mlx.optimizers as optim
import numpy as np
from train import Generator


class Critic(nn.Module):
    def __init__(self):
        super().__init__()
        self.convs=[nn.Conv2d(3,16,3,1,1),nn.Conv2d(16,32,4,2,1),
                    nn.Conv2d(32,48,4,2,1),nn.Conv2d(48,64,4,2,1),nn.Conv2d(64,1,3,1,1)]

    def __call__(self,x):
        for f in self.convs[:-1]:
            x=nn.leaky_relu(f(x),.2)
        return self.convs[-1](x)


def align(img,mask):
    known=1-mask
    num=known.sum((1,2),keepdims=True)
    mean=(img*known).sum((1,2),keepdims=True)/num
    rgb=img-mean
    scale=mx.sqrt((rgb*rgb*known).sum((1,2,3),keepdims=True)/(3*num)+.025)
    rgb=rgb/scale
    return rgb,mx.concatenate([known-.5,rgb*known],axis=-1)


def dloss(d,real,fake,importance):
    real_logit=d(real)
    fake_logit=d(mx.stop_gradient(fake))
    return mx.mean(importance*(mx.square(real_logit-1)+mx.square(fake_logit)))


def gloss(g,d,img,x,mask,importance):
    output=g(x)
    diff=output-img
    fake=img+diff*mask
    adversarial=mx.mean(importance*mx.square(d(fake)-1))
    l1=mx.mean(mx.abs(diff)*(mask+.05))
    return l1+.12*adversarial


def train(root,count,batch):
    rng=np.random.default_rng(574)
    mx.random.seed(574)
    frames=np.concatenate([np.load(root/f'frames{k}.npy') for k in range(6)])
    masks=np.load(root/'holes.npy')
    gen,dis=Generator(),Critic()
    gen.load_weights(str(root/'net8000.npz'))
    gopt=optim.Adam(learning_rate=.000065,betas=[.5,.99])
    dopt=optim.Adam(learning_rate=.00017,betas=[.5,.99])
    gopt.init(gen.trainable_parameters())
    dopt.init(dis.trainable_parameters())
    dg=nn.value_and_grad(dis,dloss)
    gg=nn.value_and_grad(gen,gloss)
    state=[gen.state,dis.state,gopt.state,dopt.state]
    mx.eval(state)

    @partial(mx.compile,inputs=state,outputs=state)
    def step(img,mask):
        mask=mask.astype(mx.float32)/255
        target,x=align(img.astype(mx.float32)/127.5-1,mask)
        weight=mask.reshape(batch,8,8,8,8,1).max((2,4))
        err_d,grad=dg(dis,target,target*(1-mask)+gen(x)*mask,weight)
        grad,_=optim.clip_grad_norm(grad,1)
        dopt.update(dis,grad)
        err_g,grad=gg(gen,dis,target,x,mask,weight)
        grad,_=optim.clip_grad_norm(grad,.5)
        gopt.update(gen,grad)
        return err_d,err_g

    t=time.time()
    total=np.zeros(2)
    for i in range(1,count+1):
        x,y=rng.integers(0,33,size=2)
        img=frames[rng.integers(0,len(frames),size=batch),y:y+64,x:x+64,:]
        mask=masks[rng.integers(0,len(masks),size=batch),:,:,None]
        if rng.random()<.5:
            img=img[:,::-1]
        if rng.random()<.5:
            img=img[:,:,::-1]
        if rng.random()<.25:
            img=img.transpose(0,2,1,3)
        if rng.random()<.2:
            mask=mask.transpose(0,2,1,3)
        d,g=step(mx.array(np.ascontiguousarray(img)),mx.array(np.ascontiguousarray(mask)))
        mx.eval(state,d,g)
        total+=[d.item(),g.item()]
        if i%100==0:
            print(i,total/100,round(time.time()-t,2),flush=True)
            total[:]=0
        if i%500==0:
            gen.save_weights(str(root/f'gan{i}.npz'))


if __name__=='__main__':
    train(Path(sys.argv[1]),int(sys.argv[2]),int(sys.argv[3]))
