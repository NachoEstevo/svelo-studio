import test from 'node:test'
import assert from 'node:assert/strict'
import {orientedFrame,tileQueue,workerCount} from '../lib/xtrans.js'

test('X-Trans workers respect the CPU, memory and tile limits',()=>{
  const wide = {hardwareConcurrency:12,deviceMemory:8}
  assert.equal(workerCount(6246,4170,wide),6)
  assert.equal(workerCount(6246,4170,{...wide,deviceMemory:4}),2)
  assert.equal(workerCount(6246,4170,{hardwareConcurrency:2}),1)
  assert.equal(workerCount(6246,516,wide),1)
  assert.equal(workerCount(4934,3296,wide),5)
})

test('The tile queue respects all earlier writes even when completions arrive in reverse order',()=>{
  // Include 515 and 516 pixels left at an origin, where LibRaw changes
  // its final write bounds, and the narrowest possible partial tile.
  for (const width of [512,518,519,1014,1015,4934,6032,6246,7752]) {
    for (const height of [518,519,1014,1015,3296,4028,4170,5178]) {
      const queue = tileQueue(width,height)
      const finished = new Set(), running = []
      let total = 0
      const key = (x,y) => x+':'+y
      for (let y=3; y<height-19; y+=496)
        for (let x=3; x<width-19; x+=496) total++
      while (finished.size<total) {
        let tile
        while ((tile=queue.next())) {
          const {x,y,w,h,top,left} = tile
          assert.equal(x%6,left%6)
          assert.equal(y%6,top%6)
          assert.equal(x<8,left===3)
          assert.equal(y<8,top===3)
          assert.ok(w<=528 && h<=528 && w-x>=20 && h-y>=20)
          assert.equal(w-x,Math.min(515,width-left))
          assert.equal(h-y,Math.min(515,height-top))
          if (left>3) assert.ok(finished.has(key(left-496,top)))
          if (top>3) {
            assert.ok(finished.has(key(left,top-496)))
            if (left+496<width-19) assert.ok(finished.has(key(left+496,top-496)))
          }
          running.push(tile)
        }
        assert.ok(running.length,'A valid tile must be ready')
        const done = running.pop()
        const id = key(done.left,done.top)
        assert.ok(!finished.has(id))
        finished.add(id)
        assert.equal(queue.finish(done),finished.size===total)
      }
      assert.equal(queue.next(),null)
      assert.equal(running.length,0)
    }
  }
})

test('LibRaw orientation follows sensor coordinates after demosaicing and preserves all 16 bits',()=>{
  const pack = cells => Uint16Array.from(cells.flatMap(n=>[n,4096+n,65535-n,65535]))
  const source = pack([1,2,3,4,5,6])
  const cases = [[0,[1,2,3,4,5,6]],[3,[6,5,4,3,2,1]],[5,[3,6,2,5,1,4]],[6,[4,1,5,2,6,3]]]
  for (const [flip,expected] of cases) {
    const {width,height,rgba} = orientedFrame(source,3,2,flip)
    assert.deepEqual([width,height],flip&4?[2,3]:[3,2])
    assert.deepEqual(rgba,pack(expected))
    assert.notEqual(rgba.buffer,source.buffer)
  }
})
