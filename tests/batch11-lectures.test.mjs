import test from 'node:test'
import assert from 'node:assert/strict'
import {
  activeSegmentAt,
  buildBoundedTutorContext,
  buildSmartSpeedMap,
  buildSpeakerQa,
  createSampleLecture,
  detectSlideChanges,
  DoubtStore,
  exportLectureNotebookHtml,
  generateChapters,
  mergeChapters,
  pairBilingualCaptions,
  parseLectureVoice,
  parseSrtOrVtt,
  searchLectures,
  splitChapter,
} from '../src/studios/lectures/engine.ts'
import {deskAction} from '../src/desk-commands.ts'

test('101: SRT/VTT parsing and 10-minute alignment markers within 1 second', () => {
  const srt = [
    '1',
    '00:00:00,000 --> 00:00:25,000',
    '[Speaker A] Welcome to machines.',
    '',
    'MALFORMED BLOCK',
    '',
    '2',
    '00:05:00,000 --> 00:05:30,000',
    'Slip formula s = (Ns - Nr) / Ns.',
    '',
    '3',
    '00:09:40,000 --> 00:10:00,000',
    'Closing remarks.',
  ].join('\n')
  const {cues, skipped} = parseSrtOrVtt(srt)
  assert.equal(cues.length, 3)
  assert.equal(skipped, 1)
  assert.equal(cues[0].speaker, 'Speaker A')
  assert.equal(activeSegmentAt(cues, 10), 0)
  assert.equal(activeSegmentAt(cues, 310), 1)
  assert.equal(activeSegmentAt(cues, 590), 2)
  assert.equal(activeSegmentAt(cues, 100), -1)
  // Sample 10-min fixture checks 5 markers
  const sample = createSampleLecture()
  for (const [sec, expectedId] of [[5, 'cue-1'], [40, 'cue-2'], [130, 'cue-3'], [370, 'cue-6'], [570, 'cue-8']]) {
    assert.equal(sample.cues[activeSegmentAt(sample.cues, sec)].id, expectedId)
  }
})

test('102: cross-recording search returns playFrom -10s and zero fake hits', () => {
  const l1 = createSampleLecture()
  const l2 = {...createSampleLecture(), id: 'machines-l5', title: 'Machines L5'}
  const hits = searchLectures([l1, l2], 'slip')
  assert.ok(hits.length >= 2)
  assert.ok(hits.some(h => h.lectureId === 'machines-l4'))
  assert.ok(hits.some(h => h.lectureId === 'machines-l5'))
  assert.equal(hits[0].playFrom, Math.max(0, hits[0].start - 10))
  assert.deepEqual(searchLectures([l1], 'nonexistent quantum zebra'), [])
})

test('103: slide-change detection masks webcam overlay, ignores cursor jitter, tracks repeats', () => {
  const mk = (time, label, fill, camFill = 0, cursorX = -1) => {
    const w = 16, h = 16
    const pixels = new Uint8Array(w * h).fill(fill)
    // Webcam overlay in bottom-right corner (x>=0.75, y>=0.75)
    for (let y = 12; y < 16; y++) for (let x = 12; x < 16; x++) pixels[y * w + x] = camFill
    if (cursorX >= 0) pixels[cursorX] = 250
    return {time, label, pixels, width: w, height: h}
  }
  const frames = [
    mk(0, 'Slide A', 20, 10, 1),
    mk(1, 'Slide A cam moved', 20, 220, 3), // webcam changed + cursor moved -> NOT a slide change
    mk(2, 'Fade mid', 90, 220),             // unstable single fade frame -> NOT committed
    mk(3, 'Slide B', 180, 100),
    mk(4, 'Slide B stable', 180, 105),
    mk(5, 'Slide A return', 20, 50),
    mk(6, 'Slide A return stable', 20, 55),
  ]
  const res = detectSlideChanges(frames, {mask: {x: 0.72, y: 0.72, w: 0.28, h: 0.28}})
  assert.equal(res.unique.length, 2)
  assert.equal(res.repeats.length, 1)
  assert.equal(res.repeats[0].firstAppearanceId, 'slide-1')
  assert.equal(res.unique[1].time, 3)
})

test('104/105/106: chapters keep edits, doubts persist across reload, tutor never leaks future', () => {
  const sample = createSampleLecture()
  const ch0 = generateChapters(sample.duration, sample.cues)
  assert.ok(ch0.length >= 2)
  for (let i = 1; i < ch0.length; i++) assert.ok(ch0[i].start >= ch0[i - 1].end)
  const edited = ch0.map((c, i) => i === 0 ? {...c, title: 'My Custom Intro', edited: true} : c)
  const regen = generateChapters(sample.duration, sample.cues, [], edited)
  assert.equal(regen[0].title, 'My Custom Intro')
  assert.equal(splitChapter(regen, regen[0].id, Math.floor((regen[0].start + regen[0].end) / 2)).length, regen.length + 1)
  assert.equal(mergeChapters(regen, regen[0].id).length, regen.length - 1)

  const store = new DoubtStore()
  const d1 = store.add(sample.id, 130, 'Why is slip dimensionless?', sample.cues, 'Slide 2')
  const d2 = store.add(sample.id, 370, 'Explain P_cu?', sample.cues, 'Slide 3')
  store.setStatus(d1.id, 'resolved')
  const restored = DoubtStore.fromJSON(store.toJSON())
  assert.equal(restored.items.find(d => d.id === d1.id).status, 'resolved')
  assert.equal(restored.items.find(d => d.id === d2.id).status, 'open')

  // Tutor paused at 150s must NOT leak copper loss from 360s!
  const ctx = buildBoundedTutorContext(sample.cues, 150, 'Slide 2', 60)
  assert.match(ctx.excerpt, /slip/i)
  assert.doesNotMatch(ctx.excerpt, /copper loss|circle diagram/i)
  assert.equal(ctx.resumeAt, 150)
})

test('107/108/109/110: bilingual fallback, board-safe speed map, speaker overlap, XSS-safe A4 HTML', () => {
  const sample = createSampleLecture()
  const missing = pairBilingualCaptions(sample.cues, [], {slip: 'slip'})
  assert.equal(missing.modelStatus, 'missing-model')
  const paired = pairBilingualCaptions(sample.cues, sample.secondaryCues ?? [], {slip: 'slip'})
  assert.equal(paired.modelStatus, 'paired-track')
  assert.ok(paired.rows[0].secondary.length > 0)

  const speed = buildSmartSpeedMap(sample.duration, sample.cues, [{id: 's', index: 1, time: 300, label: 'Board', signature: 'x', isRepeat: false}])
  assert.ok(speed.savedSec > 0)
  assert.ok(speed.segments.some(s => s.reason === 'board' && s.speed === 1.0))
  assert.ok(speed.segments.some(s => s.reason === 'formula' && s.speed < 1.0))

  const qa = buildSpeakerQa([
    {id: 'a', start: 0, end: 10, speaker: 'Speaker B', text: 'Why is slip positive?'},
    {id: 'b', start: 11, end: 20, speaker: 'Speaker A', text: 'Because Nr < Ns.'},
    {id: 'c', start: 19, end: 25, speaker: 'Speaker B', text: 'Overlapping remark'},
  ], {'Speaker B': 'student', 'Speaker A': 'lecturer'})
  assert.equal(qa.pairs.length, 1)
  assert.equal(qa.pairs[0].uncertain, false)

  const html = exportLectureNotebookHtml({
    title: 'Test <script>alert(1)</script>',
    chapters: [{id: 'c1', start: 0, end: 10, title: 'Intro', preview: 'Preview'}],
    slides: [], doubts: [], privateNotes: 'TOP_SECRET_NOTE', includePrivateNotes: false, recordingMissing: true,
  })
  assert.doesNotMatch(html, /<script>/)
  assert.doesNotMatch(html, /TOP_SECRET_NOTE/)
  assert.match(html, /size:A4/)
  assert.match(html, /Recording file unavailable/)

  assert.equal(deskAction('Open lecture studio'), 'openLectures')
  assert.equal(parseLectureVoice('Where did the professor explain slip?').value, 'slip')
})
