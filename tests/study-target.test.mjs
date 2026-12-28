import {readFileSync} from 'node:fs'
import {studyWarnings} from '../src/study-checks.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {gunzipSync} from 'node:zlib'
import {lineAtPoint,locateLine} from '../src/study-target.ts'

test('repeated text needs disambiguation before choosing a line',()=>{
  const rows=['Voltage 5 V','Voltage 30 V'].map((text,i)=>({text,x:5,y:5+i*45,w:200,h:24}))
  assert.match(locateLine(rows,'voltage',250,120).reason,/Several/)
  assert.equal(locateLine(rows,'voltage 5',250,120).text,'Voltage 5 V')
  assert.ok(!locateLine(rows,{x:225,y:100},250,120).pick)
})

test('Windows OCR locates the indicated line across 20 generated study scenes',{skip:process.platform!=='win32'}, t=>{
  const result=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-File','tests/study-target.ps1'],{encoding:'utf8',windowsHide:true,maxBuffer:5000000,timeout:45000})
  const screens=result.trim().split(/\r?\n/).map(row=>JSON.parse(row.replace(/^\uFEFF/,'')))
  assert.equal(screens.length,20)
  let selected=0
  for (const [i,screen] of screens.entries()){
    const y=53+100*(i%3)
    const point={x:69+i%7,y}
    const pixels=new Uint8ClampedArray(gunzipSync(Buffer.from(screen.pixels,'base64')))
    const target=lineAtPoint(pixels,1920,480,point)??locateLine(screen.reading.lines,point,1920,480).pick
    // S12 is a diagram without readable words. Require a box instead of a guess.
    if(i===11){assert.ok(!target);continue}
    if(!target){t.diagnostic('No confident target on screen '+(i+1));continue}
    assert.ok(target.y<=y && target.y+target.h>=y && target.h<90 && target.x<=60 && target.w>38, 'Bounds on scene '+(i+1))
    // Require the entire visible equation, including the last term and any subscripts.
    let ink=0,inside=0
    for(let row=y-15;row<y+33;row++){
      for(let col=0;col<1920;col++){
        if(pixels[(row*1920+col)*4]>120)continue
        ink++
        if(row>=target.y && row<target.y+target.h && col>=target.x && col<target.x+target.w)inside++
      }
    }
    assert.ok(ink>0 && inside/ink>.97,'Partial selection on scene '+(i+1)+' '+(inside/ink).toFixed(3))
    selected++
  }
  t.diagnostic('Correct text targets '+selected+'/20, with one deliberately text-free diagram')
  assert.ok(selected>=18)
})


test('clarification prompts match the twenty curated text and context pairs',()=>{
  const {scenes}=JSON.parse(readFileSync(new URL('./fixtures/study-scenes.json',import.meta.url),'utf8'))
  assert.equal(scenes.length,20)
  for(const scene of scenes){
    const warnings=studyWarnings(scene.target_text,scene.expected_context)
    assert.equal(warnings.length>0,Boolean(scene.expected_clarification),scene.title+' '+warnings.join(' '))
  }
})
