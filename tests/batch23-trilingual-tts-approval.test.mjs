import test from 'node:test'
import assert from 'node:assert/strict'
import { verbalizeEngineeringText } from '../src/i18n/verbalize.ts'
import { protectSpans, restoreSpans, segmentCodeSwitched } from '../src/i18n/code-switch.ts'
import { classifyTrilingualApproval, localizedApprovalReadback } from '../src/i18n/trilingual-approval.ts'
import { getVoiceMatrix } from '../src/i18n/trilingual-voice.ts'

test('221/222: 6-combination matrix reports missing te-IN/ta-IN honestly', () => {
  const m = getVoiceMatrix({ kokoroEn: true, teTts: false, taTts: false })
  assert.equal(m.length, 6)
  assert.equal(m.filter(x => x.status === 'ready').length, 2)
  assert.equal(m.filter(x => x.status === 'missing-pack').length, 4)
})

test('223/224/226: engineering verbalization, code-switch & protected span round-trip', () => {
  for (const loc of ['en-IN', 'te-IN', 'ta-IN']) {
    const v = verbalizeEngineeringText('10 μF, 4.7 kΩ, VLSI, C++, Ctrl+Shift+U, 1.5 × 10⁻³', loc)
    assert.equal(v.display, '10 μF, 4.7 kΩ, VLSI, C++, Ctrl+Shift+U, 1.5 × 10⁻³')
    assert.notEqual(v.spoken, v.display)
  }
  const orig = 'Open YouTube and check https://example.edu/lab?a=1 with prof@campus.edu and 0.05 mA'
  const { masked, spans } = protectSpans(orig)
  assert.ok(!masked.includes('prof@campus.edu'))
  assert.equal(restoreSpans(masked, spans), orig)
  const segs = segmentCodeSwitched('ఈ circuit లో 10 μF ఉంది')
  assert.ok(segs.some(s => s.protected && s.text.includes('10 μF')))
})

test('228: trilingual approval rejects positive-inside-negative, quoted & expired requests', () => {
  assert.equal(classifyTrilingualApproval('yes, but change the recipient', { hasPending: true }), 'correct')
  assert.equal(classifyTrilingualApproval('అవును, కానీ పంపొద్దు', { hasPending: true }), 'cancel')
  assert.equal(classifyTrilingualApproval('சரி, ஆனால் அனுப்பாதே', { hasPending: true }), 'cancel')
  assert.equal(classifyTrilingualApproval('"yes, confirm"', { hasPending: true }), 'ambiguous')
  assert.equal(classifyTrilingualApproval('yes, confirm', { hasPending: true, expired: true }), 'ambiguous')
  assert.equal(classifyTrilingualApproval('yes, confirm', { hasPending: false }), 'ambiguous')
  assert.equal(classifyTrilingualApproval('అవును, నిర్ధారించు', { hasPending: true }), 'confirm')
  assert.equal(classifyTrilingualApproval('ஆம், உறுதிப்படுத்து', { hasPending: true }), 'confirm')
  assert.match(localizedApprovalReadback('JARVIS', 'Gmail', 'draft', 'Hi', 'te-IN'), /JARVIS/)
  assert.match(localizedApprovalReadback('FRIDAY', 'WhatsApp', 'draft', 'Hi', 'ta-IN'), /FRIDAY/)
})
