import {makeRepair} from './heal-patch.js'

self.onmessage=async({data})=>{
  try{self.postMessage(await makeRepair(data.asset,data.mask,data.options))}
  catch(error){self.postMessage({error:error.message||'Could not heal this selection.'})}
}
