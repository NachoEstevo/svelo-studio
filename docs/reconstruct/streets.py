"""Draw labeled streets for the context branch. No photos are used."""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from scenes import chance, color, matte, pick, rng, uniform

# Labels describe the visible material behind a synthetic occluder.
OPEN, BUILT, OBJECT, FOLIAGE = range(4)
yy, xx = np.mgrid[-32:32,-32:32].astype('f')


def street():
    # Perspective grid. Vary the bond, shadows and inset of the windows.
    depth = 1+uniform(-.007,.007)*xx+uniform(-.004,.004)*yy
    x = (xx+uniform(-.14,.14)*yy)/depth
    y = (yy+uniform(-.29,.29)*xx)/depth
    row = y/uniform(2.5,14)+uniform(0,9)
    col = x/uniform(3,19)+uniform(0,9)
    if chance(.35):
        col += .5*(np.floor(row)%2)
    wall = np.asarray(color(pick(60,210)))
    pane = color(pick(15,145)) if chance(.65) else wall+uniform(-28,28)
    grid = (row%1<uniform(.4,.95)) & (col%1<uniform(.32,.95))
    data = np.where(grid[...,None],pane,wall).astype('f')
    brightness = np.random.normal(0,uniform(0,27),(52,52,1)).astype('f')
    data += brightness[np.floor(row).astype(int)%52,np.floor(col).astype(int)%52]
    labels = np.full((64,64),BUILT,dtype=np.uint8)
    roof = y<uniform(-60,-10)
    data[roof],labels[roof] = color(pick(154,248)),OPEN
    # Pavement and curbs. Crosswalk markings belong to the ground plane.
    ground = y-uniform(-23,32)
    data[ground>=0],labels[ground>=0] = color(pick(40,190)),OPEN
    if chance(.7):
        data[(ground>0)&(ground<uniform(.5,3))] = color()
    if chance(.46):
        stripe = (ground+uniform(-.8,.8)*x)/(1+.01*ground)
        data[(ground>3)&(stripe%uniform(5,16)<uniform(.7,3))] = color(pick(160,255))
    noise = np.random.standard_normal((64,64)).astype('f')
    for side in (4,8,16,32):
        field = np.random.standard_normal((side,side)).astype('f')
        noise += np.asarray(Image.fromarray(field).resize((64,64),2))
    if chance(.6):
        # Irregular canopy edges, with shadows at several scales.
        canopy = ((xx-uniform(-38,38))/uniform(9,34))**2+((yy+uniform(0,33))/uniform(9,35))**2
        leaves = canopy<1+.18*noise
        labels[leaves] = FOLIAGE
        data[leaves] = np.array(color(pick(40,155)))+[0,18,-6]+noise[leaves,None]*uniform(8,24)
    im = Image.fromarray(np.clip(data,0,255).astype('uint8'))
    target = Image.fromarray(labels)
    rgb,ids = ImageDraw.Draw(im),ImageDraw.Draw(target)

    def paint(shape,box,fill,label=OBJECT,**kwargs):
        getattr(rgb,shape)(box,fill=fill,**kwargs)
        getattr(ids,shape)(box,fill=label,**kwargs)

    for _ in range(pick(0,3)):
        u,v = pick(0,63),pick(21,74)
        if chance(.55):
            # Vehicles with bodywork, windows, trim and wheels.
            w = pick(7,35)
            h = pick(max(5,w//2),int(w*1.45))
            l,r,t = u-w,u+w,v-h
            for i in (u-w*.65,u+w*.65):
                radius = max(1,int(h*.15))
                paint('ellipse',(i-radius,v-radius,i+radius,v+radius),color(pick(12,57)))
            paint('rounded_rectangle',(l,t,r,v),color(),radius=max(1,h//6))
            panes = pick(1,4)
            for j in range(panes):
                a,b = l+j*2*w/panes,l+(j+1)*2*w/panes-1
                paint('rectangle',(a+1,t+1,b,t+h*.5),color(pick(20,115)))
            paint('line',(l,t+h*.75,r,t+h*.75),color(),width=pick(1,3))
        else:
            # Figures and street furniture interrupt otherwise long lines.
            h = pick(11,56)
            w = max(2,int(h*uniform(.11,.2)))
            paint('ellipse',(u-.6*w,v-h,u+.6*w,v-h*.8),color())
            pants = color(pick(25,120))
            for sign in (-1,1):
                paint('line',(u,v-h*.5,u+sign*pick(1,w),v),pants,width=w)
            paint('rounded_rectangle',(u-w,v-h*.82,u+w,v-h*.35),color(),radius=w//2)
    if chance(.35):
        w,spacing = pick(1,3),pick(4,13)
        fill = color()
        top = pick(5,53)
        for i in range(pick(0,8),64,spacing):
            paint('line',(i,top,i,68),fill,BUILT,width=w)
        paint('line',(-2,top,68,top),fill,BUILT,width=w)
    if chance(.75):
        im = im.filter(ImageFilter.GaussianBlur(uniform(.2,1.25)))
    values = np.asarray(im).astype('f')
    values += (uniform(-1.2,1.2)*xx+uniform(-1,1)*yy+noise*uniform(0,9))[...,None]
    sat = uniform(.12,1.12)
    values = values*sat+values.mean(-1,keepdims=True)*(1-sat)
    return np.clip(values,0,255).astype('uint8'),np.asarray(target)


if __name__=='__main__':
    rng.seed(9801)
    np.random.seed(9801)
    root = Path(sys.argv[1])
    images,labels = zip(*(street() for _ in range(16384)))
    np.savez(root/'streets.npz',images=images,labels=labels,masks=[matte() for _ in range(8192)])
