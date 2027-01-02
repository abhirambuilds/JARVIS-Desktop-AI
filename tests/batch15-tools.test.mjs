import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ClipboardShelf,
  contrastRatio,
  diffFolders,
  findExactDuplicates,
  measureScreenGap,
  planBatchRename,
  renderTemplate,
  sanitizeTabCollection,
  shouldBlankPinnedTile,
} from '../src/studios/tools/engine.ts'

test('141/142/143/145/146: pin blanking, DPI ruler, WCAG 21:1, secret shelf & inert template', () => {
  assert.equal(shouldBlankPinnedTile({hwnd: 1, protected: false}, {hwnd: 2, protected: false}), true)
  assert.equal(shouldBlankPinnedTile({hwnd: 1, protected: false}, {hwnd: 1, protected: false, title: 'Bitwarden'}), true)
  assert.equal(measureScreenGap({x: -100, y: 0}, {x: 100, y: 0}, 1.25).physicalDx, 250)
  assert.equal(contrastRatio('#000000', '#ffffff').ratio, 21)

  const shelf = new ClipboardShelf()
  assert.equal(shelf.pin('bad', 'my key sk-1234567890abcdef').ok, false)
  assert.equal(shelf.pin('ok', 'Project abstract draft', 1000, 0).ok, true)
  assert.equal(shelf.active(500).length, 1)
  assert.equal(shelf.active(2000).length, 0)

  assert.equal(renderTemplate('Exp {{n}}', {}).ok, false)
  assert.equal(renderTemplate('Exp {{n}}', {n: 'rm -rf /'}).text, 'Exp rm -rf /')
})

test('147/148/149/150: batch rename undo, exact dups, tab sanitizer & folder diff', () => {
  const plan = planBatchRename(['a.png', 'b.png'], 'lab')
  assert.equal(plan.ok, true)
  assert.equal(plan.undo[0].from, 'lab-01.png')
  assert.equal(plan.undo[0].to, 'a.png')

  const dups = findExactDuplicates([{path: 'x', size: 10, hash: 'h1'}, {path: 'y', size: 10, hash: 'h1'}, {path: 'z', size: 12, hash: 'h2'}])
  assert.equal(dups.length, 1)
  assert.equal(dups[0].length, 2)

  const tabs = sanitizeTabCollection(['https://example.com/a?id=1&token=xyz', 'https://example.com/a?id=1', 'javascript:alert(1)'])
  assert.deepEqual(tabs.tabs, ['https://example.com/a?id=1'])
  assert.equal(tabs.dropped, 2)

  const diff = diffFolders({'a.ts': '1', 'old.ts': '2', 'node_modules/m': '9'}, {'a.ts': '1b', 'new.ts': '2', 'c.ts': '3'})
  assert.deepEqual(diff.modified, ['a.ts'])
  assert.deepEqual(diff.renamed, [{from: 'old.ts', to: 'new.ts'}])
  assert.deepEqual(diff.added, ['c.ts'])
})
