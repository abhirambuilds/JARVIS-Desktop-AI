// Bundle the pinned model at setup so the camera needs no network at runtime.
const fs = require('node:fs/promises')
const path = require('node:path')
const {createHash} = require('node:crypto')
const dest = path.join(__dirname,'../public/local-media/hands')
const digest = 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1'
const valid = data => createHash('sha256').update(data).digest('hex') === digest
async function prepare(){
  await fs.mkdir(dest,{recursive:true})
  const model = path.join(dest,'hand_landmarker.task')
  if (!(await fs.readFile(model).then(valid).catch(()=>false))) {
    const res = await fetch('https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task')
    const bytes = Buffer.from(await res.arrayBuffer())
    if (!res.ok || !valid(bytes)) throw Error('Could not verify the hand tracking model.')
    await fs.writeFile(model,bytes)
  }
  const wasm = path.join(path.dirname(require.resolve('@mediapipe/tasks-vision')),'wasm')
  for(const file of await fs.readdir(wasm)){
    if(file.startsWith('vision_wasm_')) await fs.copyFile(path.join(wasm,file),path.join(dest,file))
  }
}
prepare().catch(error=>{console.error(error);process.exitCode=1})
