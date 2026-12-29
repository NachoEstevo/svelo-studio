import assert from 'node:assert/strict'
import test from 'node:test'
import {activeAlbum,albums,openAlbum,selectAlbum} from '../lib/albums.js'

const photos=['a','b','c','d'].map(id=>({id}))
photos.push({id:'demo',demo:true})

test('Existing originals reopen a folder without duplicates, including after removal',()=>{
  const trip=openAlbum(photos,'Trip',['a','b','b','demo','missing'])
  assert.deepEqual(trip.ids,['a','b'])
  assert.equal(openAlbum(photos,'Trip',['b','c']).id,trip.id)
  assert.deepEqual(activeAlbum(photos).ids,['a','b','c'])
  assert.equal(openAlbum(photos,'Empty',['demo']),null)
  assert.deepEqual(activeAlbum(photos.slice(1)).ids,['b','c'])
  assert.equal(activeAlbum(photos.slice(3)),null)
  assert.deepEqual(albums(photos.slice(3)),[])
  const other=openAlbum(photos,'Trip',['d'])
  assert.notEqual(other.id,trip.id)
  assert.equal(openAlbum(photos,'Trip',['c'],other.id).id,other.id)
  openAlbum(photos,'Trip',['b'],trip.id,false)
  assert.equal(activeAlbum(photos).id,other.id)
  selectAlbum(trip.id)
  assert.deepEqual(activeAlbum(photos).ids,['a','b','c'])
  selectAlbum(null)
  assert.equal(activeAlbum(photos),null)
  assert.equal(albums(photos).length,2)
})
