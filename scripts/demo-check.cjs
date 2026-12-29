// Only invoked by --demo-check in the isolated smoke profile.
const path=require('node:path')
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
module.exports=async function demo(win,app,root){
  const ui=expr=>win.webContents.executeJavaScript(expr,true)
  async function until(expr){
    for(let i=0;i<300;i++){
      if(await ui(expr))return
      await delay(100)
    }
    throw Error('Demo check failed at '+expr)
  }
  await until("document.querySelector('.reader-toggle')!==null")
  await ui("document.querySelector('.skip')?.click()")
  await until("!document.querySelector('.skip')")
  await ui("(()=>{const b=document.createElement('strong');b.textContent='DEMO  /  SIMULATED INPUT'; b.style.cssText='position:fixed;bottom:14px;left:18px;z-index:99999;padding:8px;background:#061724;color:#70edff;font:14px monospace;pointer-events:none';document.body.append(b)})()")
  await ui("document.querySelector('.reader-toggle').click()")
  await until("!!document.querySelector('.sr-shell')")
  for(const ext of ['pdf','pptx']){
    win.readerFixture=path.join(root,'demo','capacitor.'+ext)
    await ui("[...document.querySelectorAll('.sr-top-actions button')].find(b=>/open pdf/i.test(b.innerText)).click()")
    await until(ext==='pdf'?"!!document.querySelector('.pdfv-stage canvas')":"document.querySelectorAll('.sr-slide-thumbs button').length===3")
    console.log('DEMO opened '+ext)
    await delay(1900)
  }
  await ui("document.querySelector('[aria-label=\"Close Reading Desk\"]').click()")
  await until("!document.querySelector('.sr-shell')")
  await ui("document.querySelector('.games-toggle').click()")
  await until("!!document.querySelector('.gr-chess')")
  await delay(2000)
  console.log('RC_DEMO_OK')
  app.quit()
}
