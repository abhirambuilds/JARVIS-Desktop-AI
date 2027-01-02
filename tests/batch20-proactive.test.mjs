import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applyDictionary,
  classifyBuildStatus,
  detectNoticeChange,
  evaluateRules,
  isDownloadComplete,
  NotificationInbox,
  parseDashboardRequest,
  parseFeedItems,
  sanitizeContextManifest,
  sanitizeDashboardLayout,
  swapDashboardWidgets,
} from '../src/studios/proactive/engine.ts'

test('191-200: dict, safe RSS, notice diff, downloads, build exit, rules, quiet inbox, manifest & dashboard', () => {
  assert.equal(applyDictionary('learning vlsi basics', [{spoken: 'vlsi', written: 'VLSI'}]), 'learning VLSI basics')
  assert.equal(parseFeedItems('<notxml>').invalid, true)
  const feed = parseFeedItems('<rss><item><title><![CDATA[<b>Robotics</b>]]></title><link>https://example.com/1</link></item><item><title>Robotics</title><link>https://example.com/1</link></item></rss>')
  assert.equal(feed.items.length, 1)
  assert.equal(feed.items[0].title, 'Robotics')

  assert.equal(detectNoticeChange('Exam 10 May 42 views', 'Exam 10 May 99 views'), false)
  assert.equal(detectNoticeChange('Exam 10 May', 'Exam 12 May'), true)
  assert.equal(isDownloadComplete('report.pdf.crdownload', [100, 100]), false)
  assert.equal(isDownloadComplete('report.pdf', [100, 100]), true)
  assert.equal(classifyBuildStatus(null, 100, false), 'unknown')
  assert.equal(classifyBuildStatus(0, 100, false), 'success')

  const rules = [{id: 'r1', trigger: 'build-done', condition: 'study', action: 'inbox-notice', enabled: true}]
  assert.equal(evaluateRules(rules, {trigger: 'build-done', context: 'study session', budget: 1})[0].decision, 'queued-inbox-notice')
  assert.equal(evaluateRules(rules, {trigger: 'build-done', context: 'study session', budget: 0})[0].decision, 'budget-exceeded')

  const inbox = new NotificationInbox()
  assert.equal(inbox.push('build', 'ok', true, false), 'held')
  assert.equal(inbox.push('approval', 'review', true, true), 'immediate')
  assert.equal(inbox.flush().length, 1)

  assert.equal(sanitizeContextManifest({name: 'motor', refs: {docId: 'd1', approvalToken: 'x'}}).refs.approvalToken, undefined)

  const layout = parseDashboardRequest('Make me a dashboard with my next lab, current build, exam countdown and circuit plot.')
  assert.deepEqual(layout, ['next-lab', 'current-build', 'exam-countdown', 'circuit-plot'])
  assert.deepEqual(swapDashboardWidgets(layout, 0, 1).slice(0, 2), ['current-build', 'next-lab'])
  assert.deepEqual(sanitizeDashboardLayout(['next-lab', '<script>evil</script>', 'next-lab']), ['next-lab'])
})
