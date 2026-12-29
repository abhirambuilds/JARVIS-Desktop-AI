// Bundle the local PDF.js worker at build time so PDF reading needs zero CDN/network access.
const fs = require('node:fs/promises')
const path = require('node:path')

const dest = path.join(__dirname, '../public/local-media/pdf')
const src = path.join(__dirname, '../node_modules/pdfjs-dist/build/pdf.worker.min.mjs')

async function prepare() {
  await fs.mkdir(dest, {recursive: true})
  await fs.copyFile(src, path.join(dest, 'pdf.worker.min.mjs'))
}

prepare().catch(error => {
  console.error(error)
  process.exitCode = 1
})
