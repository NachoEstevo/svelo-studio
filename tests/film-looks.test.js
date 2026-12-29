import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createEngine} from '../engine/index.js'
import {filmLooks,filmGrade,currentFilm} from '../lib/film-looks.js'
import {newEdits,defaults,record,styleFrom,applyStyle} from '../lib/settings.js'
import {validateHistory} from '../lib/project-settings.js'

test('Film grades survive presets, project serialization and changes to exposure',()=>{
  for(const look of filmLooks){
    const s={...defaults(),temperature:24,grain:20,exposure:1,lutId:'previous'}
    for(const amount of [0,1,45,100]){
      Object.assign(s,filmGrade(look,amount))
      assert.equal(s.lutId,'')
      assert.deepEqual([s.exposure,s.temperature,s.grain],[1,24,20])
      const data=newEdits()
      record(data,applyStyle(defaults(),styleFrom(s)),look.name)
      const saved=JSON.parse(JSON.stringify(data))
      validateHistory(saved)
      const settings=saved.history[saved.cursor].settings
      settings.exposure=-.2
      assert.deepEqual(currentFilm(settings),{look,amount})
      settings.hsl[0][0]+=1
      assert.equal(currentFilm(settings),undefined)
    }
  }
})

test('Film grades fade to neutral and keep a rising gray ramp across the LUT',async()=>{
  const engine=await createEngine(await readFile(new URL('../engine/color.wasm',import.meta.url)))
  const reference=engine.lut({}).slice()
  for(const look of filmLooks){
    const neutral=engine.lut(filmGrade(look,0))
    assert.ok(neutral.every((v,i)=>Math.abs(v-reference[i])<1e-5),look.name)
    for(const amount of [50,100]){
      const table=engine.lut(filmGrade(look,amount))
      assert.ok(table.every(v=>v>=0&&v<=1),look.name)
      let previous=-1
      for(let n=0;n<=32;n++){
        const i=n*(33**2+33+1)*3
        const y=.2126*table[i]+.7152*table[i+1]+.0722*table[i+2]
        assert.ok(y>previous,look.name+' at '+n)
        previous=y
      }
    }
  }
})

test('Print response is editable, monotone and reverses exactly for every film',async()=>{
  const engine=await createEngine(await readFile(new URL('../engine/color.wasm',import.meta.url)))
  const reference=engine.lut({}).slice()
  for(const look of filmLooks){
    const neutral=engine.lut(filmGrade(look,0,true))
    assert.ok(neutral.every((v,i)=>Math.abs(v-reference[i])<1e-5),look.name)
    for(const amount of [1,55,100]){
      const original=filmGrade(look,amount)
      const settings=JSON.parse(JSON.stringify({...defaults(),...filmGrade(look,amount,true)}))
      assert.deepEqual(currentFilm(settings),{look,amount,print:true})
      for(const curve of settings.curves.slice(1)){
        const samples=engine.curve(curve)
        assert.ok(samples.every((v,i)=>!i||v>samples[i-1]),look.name)
      }
      const lut=engine.lut(settings).slice()
      assert.ok(lut.every(v=>v>=0&&v<=1))
      assert.notDeepEqual(lut,engine.lut(original))
      settings.curves[1][1][1]+=.01
      assert.equal(currentFilm(settings),undefined)
      Object.assign(settings,filmGrade(look,amount,false))
      assert.deepEqual(settings.curves,original.curves)
    }
  }
})
