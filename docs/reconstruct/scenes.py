"""Generate synthetic training pairs. No external photos or model weights."""
import math
import random as rng
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

size = 96
rng.seed(2781)
np.random.seed(2781)
pick = rng.randint
uniform = rng.uniform
chance = lambda p: rng.random() < p
yy, xx = np.mgrid[:size, :size].astype('f') / size


def color(v=None):
    base = v if v is not None else pick(18, 240)
    return tuple(max(0, min(255, base + pick(-46, 46))) for _ in range(3))


def texture():
    a = np.random.normal(0, 1, (size, size, 1))
    for step in (2, 4, 8, 16):
        b = np.random.normal(0, 1, (size // step, size // step))
        a[:, :, 0] += np.asarray(Image.fromarray(b.astype('f')).resize((size, size), 2))
    return a


def scene():
    # A layered, perspective-skewed arrangement of facades, shop windows,
    # rails, road and tiles with independently lit foreground and distance.
    im = Image.new('RGB', (size, size), color())
    draw = ImageDraw.Draw(im)
    tilt = uniform(-.43, .43) * rng.random()
    lean = uniform(-.3, .3) * rng.random()
    def block(x, y, w, h, fill, slope=tilt):
        def project(u, v):
            return (int(u + lean*(v-48)), int(v + slope*(u-48)))
        draw.polygon([project(x,y), project(x+w,y), project(x+w,y+h), project(x,y+h)], fill)
    if chance(.75):
        x = pick(-45, 10)
        while x < size + 12:
            width = pick(15, 116)
            block(x,-30,width,185,color())
            if chance(.85):
                a, b = pick(4,29), pick(4,32)
                w, h = pick(2,a-1), pick(2,b-1)
                window = pick(28,205)
                for y in range(pick(-20,5),120,b):
                    for j in range(x+2,x+width-w,a):
                        if chance(.85):
                            block(j,y,w,h,color(window))
                    if chance(.18):
                        block(x,y,width,pick(1,7),color())
            x += width
    if chance(.9):
        slope = uniform(-.5,.5) if chance(.45) else tilt
        start = pick(15,100)
        block(-30,start,160,140,color(),slope)
        for n in range(pick(0,5)):
            block(-30,start+pick(-12,18),160,pick(1,8),color(),slope)
        if chance(.5):
            x, y = pick(0,96), pick(start,105)
            draw.line((x,y,x+pick(-130,130),125),fill=color(),width=pick(1,9))
    for _ in range(pick(0,9)):
        x,y = pick(-10,105),pick(-10,105)
        if chance(.45):
            block(x,-20,pick(1,16),160,color())
        elif chance(.7):
            block(x-80,y,160,pick(1,20),color(),uniform(-1,1) if chance(.3) else tilt)
        else:
            draw.ellipse((x-15,y-15,x+15,y+15),color())
    if chance(.4):
        im=im.filter(ImageFilter.GaussianBlur(uniform(.35,1.7)))
    data=np.asarray(im).astype('f')
    if chance(.2):
        data[:]=color()
    light=uniform(-80,80)*(xx-.5)+uniform(-100,100)*(yy-.5)
    data+=light[:,:,None]+texture()*uniform(1,19)
    data=np.clip(data,0,255)
    return data.astype('uint8')


def matte():
    im=Image.new('L',(64,64))
    d=ImageDraw.Draw(im)
    x,y=pick(27,37),pick(26,38)
    h=pick(6,19)
    w=pick(3,h+2)
    kind=rng.random()
    if kind<.4:
        w=max(3,int(h*uniform(.25,.58)))
        d.ellipse((x-w*.52,y-h,x+w*.52,y-h*.41),255)
        d.rounded_rectangle((x-w,y-h*.62,x+w,y+h*.32),radius=3,fill=255)
        for sign in (-1,1):
            d.line((x,y,x+sign*pick(0,w+3),y+h),255,width=pick(3,6))
    elif kind<.65:
        d.rounded_rectangle((x-w,y-h,x+w,y+h),radius=pick(0,min(w,h)),fill=255)
    else:
        for _ in range(pick(2,5)):
            d.line((x+pick(-w,w),y-h,x+pick(-w,w),y+h),255,width=pick(3,11))
    return np.asarray(im)


if __name__=='__main__':
    root=Path(sys.argv[1])
    np.save(root/'holes.npy',np.array([matte() for _ in range(8192)]))
    for k in range(6):
        np.save(root/f'frames{k}.npy',np.array([scene() for _ in range(2048)]))
        print('shard',k,flush=True)
