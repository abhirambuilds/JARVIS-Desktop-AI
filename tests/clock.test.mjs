import test from 'node:test'
import assert from 'node:assert/strict'
import { clockReply } from '../src/clock.ts'
import { normalizeSpeech } from '../src/voice-gate.ts'

const ask = (input, now) => clockReply(normalizeSpeech(input), now)
const fmtTime = (date) => new Intl.DateTimeFormat('en-US', { timeStyle: 'short' }).format(date)
const fmtDate = (date) => new Intl.DateTimeFormat('en-US', { dateStyle: 'full' }).format(date)

// Use local noon dates to avoid midnight UTC/DST rollover surprises.
const regularDay = new Date(2026, 4, 15, 12, 0, 0) // Friday, May 15, 2026
const morningTime = new Date(2026, 4, 15, 9, 5, 0) // Friday, May 15, 2026 9:05 AM
const monthEnd = new Date(2026, 3, 30, 12, 0, 0) // Thursday, April 30, 2026
const monthStart = new Date(2026, 2, 1, 12, 0, 0) // Sunday, March 1, 2026
const yearEnd = new Date(2026, 11, 31, 12, 0, 0) // Thursday, December 31, 2026
const yearStart = new Date(2027, 0, 1, 12, 0, 0) // Friday, January 1, 2027
const leapEve = new Date(2024, 1, 28, 12, 0, 0) // Wednesday, February 28, 2024
const leapDay = new Date(2024, 1, 29, 12, 0, 0) // Thursday, February 29, 2024
const afterLeapDay = new Date(2024, 2, 1, 12, 0, 0) // Friday, March 1, 2024

test('time variants return formatted local time', () => {
  const expectedNoon = `It is ${fmtTime(regularDay)}.`
  const cases = [
    'What time is it?',
    "What's the time?",
    'Whats the time right now?',
    'What is the current local time?',
    'Could you please tell me the time?',
    'What time is it now please?',
    'What time is it here?',
    'Give me the time please',
    'time',
  ]
  for (const input of cases) {
    assert.equal(ask(input, regularDay), expectedNoon, input)
  }
  assert.equal(ask("What's the time right now?", morningTime), `It is ${fmtTime(morningTime)}.`)
})

test("today's date variants return formatted local date", () => {
  const expected = `Today is ${fmtDate(regularDay)}.`
  const cases = [
    "What is today's date?",
    "What's today's date?",
    'What is todays date?',
    "Today's date",
    'What is the date today?',
    'What is the current date?',
    'Show me our date',
    'Can you tell me the date please?',
    'What is today?',
  ]
  for (const input of cases) {
    assert.equal(ask(input, regularDay), expected, input)
  }
})

test('day and weekday phrasings currently supported return full local date', () => {
  const expected = `Today is ${fmtDate(regularDay)}.`
  const cases = [
    'What day is it?',
    'What day is it today?',
    'What day is today?',
    'What day of the week is it?',
    'What day of week is it today?',
    'What day do we have today?',
    "Today's day",
  ]
  for (const input of cases) {
    assert.equal(ask(input, regularDay), expected, input)
  }
})

test('date and time combined variants', () => {
  const expected = `Today is ${fmtDate(regularDay)}. It is ${fmtTime(regularDay)}.`
  const cases = [
    'What is the date and time?',
    "What's the time and date?",
    "What is today's date and time?",
  ]
  for (const input of cases) {
    assert.equal(ask(input, regularDay), expected, input)
  }
})

test('month and year queries', () => {
  assert.equal(ask('What month is it?', regularDay), 'It is May.')
  assert.equal(ask('What month are we in?', regularDay), 'It is May.')
  assert.equal(ask("What's the current month?", regularDay), 'It is May.')
  assert.equal(ask('What year is it?', regularDay), 'It is 2026.')
  assert.equal(ask('What year are we in?', regularDay), 'It is 2026.')
  assert.equal(ask("What's the year?", regularDay), 'It is 2026.')
})

test('tomorrow and yesterday cross month boundaries', () => {
  assert.equal(
    ask('What date is tomorrow?', monthEnd),
    `Tomorrow is ${fmtDate(new Date(2026, 4, 1, 12, 0, 0))}.`,
  )
  assert.equal(
    ask('What day will it be tomorrow?', monthEnd),
    `Tomorrow is ${fmtDate(new Date(2026, 4, 1, 12, 0, 0))}.`,
  )
  assert.equal(
    ask("What is yesterday's date?", monthStart),
    `Yesterday was ${fmtDate(new Date(2026, 1, 28, 12, 0, 0))}.`,
  )
  assert.equal(
    ask('What day was yesterday?', monthStart),
    `Yesterday was ${fmtDate(new Date(2026, 1, 28, 12, 0, 0))}.`,
  )
})

test('tomorrow and yesterday cross year boundaries', () => {
  assert.equal(
    ask("What is tomorrow's date?", yearEnd),
    `Tomorrow is ${fmtDate(new Date(2027, 0, 1, 12, 0, 0))}.`,
  )
  assert.equal(
    ask('What day is tomorrow?', yearEnd),
    `Tomorrow is ${fmtDate(new Date(2027, 0, 1, 12, 0, 0))}.`,
  )
  assert.equal(
    ask("What is yesterday's date?", yearEnd),
    `Yesterday was ${fmtDate(new Date(2026, 11, 30, 12, 0, 0))}.`,
  )
  assert.equal(
    ask("What is yesterday's date?", yearStart),
    `Yesterday was ${fmtDate(new Date(2026, 11, 31, 12, 0, 0))}.`,
  )
  assert.equal(
    ask('What day was yesterday?', yearStart),
    `Yesterday was ${fmtDate(new Date(2026, 11, 31, 12, 0, 0))}.`,
  )
  assert.equal(
    ask("What is tomorrow's date?", yearStart),
    `Tomorrow is ${fmtDate(new Date(2027, 0, 2, 12, 0, 0))}.`,
  )
})

test('tomorrow and yesterday handle leap day', () => {
  assert.equal(
    ask("Tomorrow's date", leapEve),
    `Tomorrow is ${fmtDate(new Date(2024, 1, 29, 12, 0, 0))}.`,
  )
  assert.equal(
    ask("Tomorrow's date", leapDay),
    `Tomorrow is ${fmtDate(new Date(2024, 2, 1, 12, 0, 0))}.`,
  )
  assert.equal(
    ask("Yesterday's date", afterLeapDay),
    `Yesterday was ${fmtDate(new Date(2024, 1, 29, 12, 0, 0))}.`,
  )
})

test('non-clock questions return null', () => {
  const cases = [
    'What is time complexity?',
    "Search for today's date",
    'What time is the meeting?',
    'What time does the store close?',
    "Tell me about today's news",
    'Schedule a call for tomorrow',
    'What is a leap year?',
    'Today is my birthday',
    'What is the current weather?',
    'Open the date picker',
    '',
    '   ',
  ]
  for (const input of cases) {
    assert.equal(ask(input, regularDay), null, input)
  }
})

// Additional spoken variations.

test('stacked trailing modifiers ("right now please") are stripped', () => {
  assert.equal(
    ask('What time is it right now please?', regularDay),
    `It is ${fmtTime(regularDay)}.`,
  )
  assert.equal(
    ask("What is today's date right now please?", regularDay),
    `Today is ${fmtDate(regularDay)}.`,
  )
})

test('short "what\'s the time here?" phrasing', () => {
  assert.equal(ask("What's the time here?", regularDay), `It is ${fmtTime(regularDay)}.`)
})

test('explicit "weekday" phrasing', () => {
  assert.equal(ask('What weekday is it?', regularDay), `Today is ${fmtDate(regularDay)}.`)
})

test('past/future verb forms for yesterday and tomorrow', () => {
  const yesterday = `Yesterday was ${fmtDate(new Date(2026, 4, 14, 12, 0, 0))}.`
  const tomorrow = `Tomorrow is ${fmtDate(new Date(2026, 4, 16, 12, 0, 0))}.`
  assert.equal(ask("What was yesterday's date?", regularDay), yesterday)
  assert.equal(ask('What was the date yesterday?', regularDay), yesterday)
  assert.equal(ask('What will the date be tomorrow?', regularDay), tomorrow)
})

test('day-of-the-week phrasing for tomorrow', () => {
  assert.equal(
    ask('What day of the week is tomorrow?', regularDay),
    `Tomorrow is ${fmtDate(new Date(2026, 4, 16, 12, 0, 0))}.`,
  )
})

test('missing apostrophe in tomorrows/yesterdays', () => {
  assert.equal(
    ask('What is tomorrows date?', regularDay),
    `Tomorrow is ${fmtDate(new Date(2026, 4, 16, 12, 0, 0))}.`,
  )
  assert.equal(
    ask('What is yesterdays date?', regularDay),
    `Yesterday was ${fmtDate(new Date(2026, 4, 14, 12, 0, 0))}.`,
  )
})

test('combined date and time with trailing "today"', () => {
  assert.equal(
    ask('What is the date and time today?', regularDay),
    `Today is ${fmtDate(regularDay)}. It is ${fmtTime(regularDay)}.`,
  )
})

test('handles exact ASR failure "What is today is day?" and related variants', () => {
  const expected = `Today is ${fmtDate(regularDay)}.`
  for (const input of [
    'What is today is day?',
    'What is today is date?',
    "What is to day's day?",
    "What is to day's date?",
    "What is today's day?",
  ]) {
    assert.equal(ask(input, regularDay), expected, input)
  }
  assert.equal(
    ask('What is tomorrow is date?', regularDay),
    `Tomorrow is ${fmtDate(new Date(2026, 4, 16, 12, 0, 0))}.`,
  )
  assert.equal(
    ask('What is yesterday is date?', regularDay),
    `Yesterday was ${fmtDate(new Date(2026, 4, 14, 12, 0, 0))}.`,
  )
  assert.equal(ask('Today is a great day', regularDay), null)
  assert.equal(ask('Tomorrow is the exam', regularDay), null)
})

test('extended calendar queries handle month and year rollovers', () => {
  assert.equal(ask('What month and year is it?', regularDay), 'It is May 2026.')
  assert.equal(ask('What is this month?', regularDay), 'It is May.')
  assert.equal(ask('What is this year?', regularDay), 'It is 2026.')
  assert.equal(ask('What is next month?', yearEnd), 'Next month is January 2027.')
  assert.equal(ask('What was last month?', yearStart), 'Last month was December 2026.')
  assert.equal(ask('What is next year?', yearEnd), 'Next year is 2027.')
  assert.equal(ask('What was last year?', yearStart), 'Last year was 2026.')
  assert.equal(
    ask('What day is the day after tomorrow?', yearEnd),
    `The day after tomorrow is ${fmtDate(new Date(2027, 0, 2, 12, 0, 0))}.`,
  )
  assert.equal(
    ask('What day was the day before yesterday?', yearStart),
    `The day before yesterday was ${fmtDate(new Date(2026, 11, 30, 12, 0, 0))}.`,
  )
})
