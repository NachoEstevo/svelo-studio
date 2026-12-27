import {mapTags} from './profile-fixture.js'

export function lookTags({sample=(h,s,v)=>[h*2-6,.82+.08*v,1-.02*s],...options}={}) {
  const data=mapTags({...options,tables:[sample]})
  return {50981:data[50937],50982:data[50938],51108:data[51107]}
}

export const renderingTags={
  ...mapTags(),
  ...lookTags({dims:[19,5,7],encoding:1}),
  50940:[11,[0,0,.5,.75,1,1]],
  51109:[10,[-.75]],
}
