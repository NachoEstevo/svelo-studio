"""Joint refinement of the RGB prediction and material classifier on synthetic streets."""
from functools import partial
from pathlib import Path
import sys
import time

import mlx.core as mx
import mlx.nn as nn
import mlx.optimizers as optim
import numpy as np

from context import Context, taps
from texture import align
from train import Generator


class Repair(nn.Module):
    def __init__(self, rgb_path, ctx_path):
        super().__init__()
        self.rgb = Generator()
        self.rgb.load_weights(str(rgb_path))
        self.ctx = Context()
        self.ctx.load_weights(str(ctx_path))

    def __call__(self, x):
        layers = self.rgb.features(x)
        inputs = mx.concatenate([layers[i] for i in taps], axis=-1)
        return layers[-1], self.ctx(inputs)


def cells(x):
    return x.reshape(x.shape[0], 16, 4, 16, 4, -1).mean((2, 4))


def metrics(model, img, mask, labels):
    rgb, inputs = align(img.astype(mx.float32) / 127.5 - 1, mask)
    out, logits = model(inputs)
    delta = out - rgb
    hole = delta * mask
    pixels = mx.sum(mask) * 3
    color = mx.sum(mx.abs(hole)) / pixels
    # Retain the visible border. Penalize signed gradients at two scales
    # so a continuation with the right contrast and wrong polarity costs more.
    slopes = 0
    for gap in [1, 3]:
        slopes += mx.sum(mx.abs(hole[:, gap:] - hole[:, :-gap]))
        slopes += mx.sum(mx.abs(hole[:, :, gap:] - hole[:, :, :-gap]))
    hidden = cells(mask)[..., 0]
    loss = nn.losses.cross_entropy(logits, labels)
    semantic = mx.mean(loss * (1 + 3 * hidden))
    correct = ((logits.argmax(-1) == labels.argmax(-1)) * (hidden == 1)).sum()
    return color, slopes / (4 * pixels), mx.mean(mx.abs(delta)), semantic, correct, (hidden == 1).sum()


def objective(model, img, mask, labels):
    color, slopes, visible, semantic, _, _ = metrics(model, img, mask, labels)
    return color + .28 * slopes + .06 * visible + .12 * semantic


def train(root, rgb, context, total=3000, batch=24):
    rng = np.random.default_rng(809)
    mx.random.seed(809)
    data = np.load(root / 'streets.npz')
    images, labels, masks = data['images'], data['labels'], data['masks']
    model = Repair(rgb, context)
    opt = optim.AdamW(learning_rate=optim.cosine_decay(.00008, total, end=.00001))
    opt.init(model.trainable_parameters())
    grad = nn.value_and_grad(model, objective)
    state = [model.state, opt.state]
    mx.eval(state)

    def samples(ids, holes, flip=False):
        x, y = images[ids], labels[ids]
        if flip:
            x, y = x[:, :, ::-1], y[:, :, ::-1]
        soft = (y[..., None] == np.arange(4)).reshape(len(ids), 16, 4, 16, 4, 4).mean((2, 4))
        return mx.array(x.copy()), mx.array(masks[holes, ..., None].astype('f') / 255), mx.array(soft.astype('f'))

    @partial(mx.compile, inputs=state, outputs=state)
    def step(x, mask, soft):
        loss, grads = grad(model, x, mask, soft)
        grads, _ = optim.clip_grad_norm(grads, 1)
        opt.update(model, grads)
        return loss

    def evaluate(i):
        totals = np.zeros(6)
        for ids in np.arange(512).reshape(-1, 32):
            values = metrics(model, *samples(ids, ids))
            mx.eval(values)
            totals += [v.item() for v in values]
        print(i, 'hidden RGB, slopes, semantic accuracy',
              *(round(v, 6) for v in [totals[0]/16, totals[1]/16, totals[4]/totals[5]]),
              round(time.time()-start, 1), flush=True)

    start = time.time()
    evaluate(0)
    for i in range(1, total + 1):
        ids = rng.integers(512, len(images), batch)
        holes = rng.integers(512, len(masks), batch)
        loss = step(*samples(ids, holes, rng.random() < .5))
        mx.eval(state, loss)
        if i % 500 == 0 or i == total:
            model.rgb.save_weights(str(root / f'color{i}.npz'))
            model.ctx.save_weights(str(root / f'classes{i}.npz'))
            evaluate(i)


if __name__ == '__main__':
    train(*map(Path, sys.argv[1:4]))
