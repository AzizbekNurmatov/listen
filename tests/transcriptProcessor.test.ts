import { describe, expect, it } from 'vitest'
import { TranscriptProcessor } from '@main/services/transcription/transcriptProcessor'

describe('TranscriptProcessor', () => {
  it('updates interim entries in place with a stable ID and replaces them on final', () => {
    const processor = new TranscriptProcessor()
    processor.reset('session-1')

    const first = processor.processMessage(
      'system',
      {
        type: 'Results',
        start: 1.0,
        duration: 0.5,
        is_final: false,
        speech_final: false,
        channel: { alternatives: [{ transcript: 'Hello there' }] }
      },
      0,
      '2026-12-22T10:00:01.000Z'
    )
    expect(first).toHaveLength(1)
    expect(first[0].type).toBe('interim')
    const interimId = first[0].type === 'interim' ? first[0].entry.id : ''

    const updated = processor.processMessage(
      'system',
      {
        type: 'Results',
        start: 1.0,
        duration: 1.2,
        is_final: false,
        speech_final: false,
        channel: { alternatives: [{ transcript: 'Hello there, tell me about yourself' }] }
      },
      0,
      '2026-12-22T10:00:01.700Z'
    )
    expect(updated).toHaveLength(1)
    expect(updated[0].type).toBe('interim')
    if (updated[0].type === 'interim') {
      expect(updated[0].entry.id).toBe(interimId)
      expect(updated[0].entry.text).toBe('Hello there, tell me about yourself')
      expect(updated[0].entry.speaker).toBe('interviewer')
    }

    const finalized = processor.processMessage(
      'system',
      {
        type: 'Results',
        start: 1.0,
        duration: 1.8,
        is_final: true,
        speech_final: false,
        channel: { alternatives: [{ transcript: 'Hello there, tell me about yourself.' }] }
      },
      0,
      '2026-12-22T10:00:02.800Z'
    )
    expect(finalized).toHaveLength(1)
    expect(finalized[0].type).toBe('final')
    if (finalized[0].type === 'final') {
      expect(finalized[0].entry.isFinal).toBe(true)
      expect(finalized[0].entry.isUtteranceEnd).toBe(false)
      expect(finalized[0].entry.startTimeMs).toBe(1000)
      expect(finalized[0].entry.endTimeMs).toBe(2800)
    }
  })

  it('tracks simultaneous independent interims for system and microphone', () => {
    const processor = new TranscriptProcessor()
    processor.reset('session-1')

    const sys = processor.processMessage(
      'system',
      {
        type: 'Results',
        start: 2.0,
        duration: 0.5,
        is_final: false,
        channel: { alternatives: [{ transcript: 'Can you hear' }] }
      },
      0
    )
    const mic = processor.processMessage(
      'microphone',
      {
        type: 'Results',
        start: 0.2,
        duration: 0.4,
        is_final: false,
        channel: { alternatives: [{ transcript: 'Yes I can' }] }
      },
      2_000
    )

    expect(sys[0].type).toBe('interim')
    expect(mic[0].type).toBe('interim')
    if (sys[0].type === 'interim' && mic[0].type === 'interim') {
      expect(sys[0].entry.id).not.toBe(mic[0].entry.id)
      expect(sys[0].entry.speaker).toBe('interviewer')
      expect(mic[0].entry.speaker).toBe('self')
      expect(sys[0].entry.startTimeMs).toBe(2000)
      expect(mic[0].entry.startTimeMs).toBe(2200)
    }
  })

  it('deduplicates repeated finalized segments within the overlap window', () => {
    const processor = new TranscriptProcessor(750)
    processor.reset('session-1')

    const first = processor.processMessage(
      'microphone',
      {
        type: 'Results',
        start: 5.0,
        duration: 1.5,
        is_final: true,
        speech_final: false,
        channel: { alternatives: [{ transcript: 'I love TypeScript.' }] }
      },
      1_000
    )
    expect(first[0].type).toBe('final')

    const duplicate = processor.processMessage(
      'microphone',
      {
        type: 'Results',
        start: 5.3,
        duration: 1.5,
        is_final: true,
        speech_final: true,
        channel: { alternatives: [{ transcript: '  i   love typescript. ' }] }
      },
      1_000
    )
    expect(duplicate.some((e) => e.type === 'final')).toBe(false)
    expect(duplicate.some((e) => e.type === 'interim_clear')).toBe(true)
    expect(duplicate.some((e) => e.type === 'utterance_end')).toBe(false)
  })

  it('preserves distinction between finalized segments and UtteranceEnd events', () => {
    const processor = new TranscriptProcessor()
    processor.reset('session-1')

    const [finalEvent] = processor.processMessage(
      'system',
      {
        type: 'Results',
        start: 1.0,
        duration: 2.0,
        is_final: true,
        speech_final: false,
        channel: { alternatives: [{ transcript: 'Walk me through your architecture' }] }
      },
      0
    )
    expect(finalEvent.type).toBe('final')
    if (finalEvent.type !== 'final') return
    expect(finalEvent.entry.isUtteranceEnd).toBe(false)

    const [endEvent] = processor.processMessage('system', { type: 'UtteranceEnd' }, 0)
    expect(endEvent).toEqual({
      type: 'utterance_end',
      sessionId: 'session-1',
      source: 'system',
      entryId: finalEvent.entry.id
    })

    // Duplicate UtteranceEnd should be ignored
    expect(processor.processMessage('system', { type: 'UtteranceEnd' }, 0)).toEqual([])
  })

  it('normalizes timestamps across staggered stream reconnect offsets', () => {
    const processor = new TranscriptProcessor()
    processor.reset('session-1')

    const [resumedEntry] = processor.processMessage(
      'microphone',
      {
        type: 'Results',
        start: 1.25,
        duration: 0.75,
        is_final: true,
        speech_final: true,
        channel: { alternatives: [{ transcript: 'Back online.' }] }
      },
      45_000
    )
    expect(resumedEntry.type).toBe('final')
    if (resumedEntry.type === 'final') {
      expect(resumedEntry.entry.startTimeMs).toBe(46_250)
      expect(resumedEntry.entry.endTimeMs).toBe(47_000)
    }
  })

  it('groups fragmented consecutive same-speaker segments across brief pauses into one block', () => {
    const processor = new TranscriptProcessor({ turnPauseThresholdMs: 2_500 })
    processor.reset('session-1')

    const [ev1] = processor.processMessage(
      'microphone',
      {
        type: 'Results',
        start: 0.0,
        duration: 1.5,
        is_final: true,
        speech_final: true,
        channel: { alternatives: [{ transcript: 'Earlier this year' }] }
      },
      0,
      '2026-12-30T07:00:00.000Z'
    )
    expect(ev1.type).toBe('final')
    if (ev1.type !== 'final') return
    const turnId = ev1.entry.id

    // Empty speech_final from brief ~400ms breath must not seal the active turn.
    const emptyEvents = processor.processMessage(
      'microphone',
      {
        type: 'Results',
        start: 1.9,
        duration: 0.1,
        is_final: true,
        speech_final: true,
        channel: { alternatives: [{ transcript: '   ' }] }
      },
      0
    )
    expect(emptyEvents).toEqual([])

    const [ev2] = processor.processMessage(
      'microphone',
      {
        type: 'Results',
        start: 2.3,
        duration: 1.7,
        is_final: true,
        speech_final: false,
        channel: { alternatives: [{ transcript: 'I migrated our API' }] }
      },
      0,
      '2026-12-30T07:00:04.000Z'
    )
    expect(ev2.type).toBe('final')
    if (ev2.type !== 'final') return

    const [ev3] = processor.processMessage(
      'microphone',
      {
        type: 'Results',
        start: 4.5,
        duration: 1.2,
        is_final: true,
        speech_final: true,
        channel: { alternatives: [{ transcript: 'to TypeScript.' }] }
      },
      0,
      '2026-12-30T07:00:05.700Z'
    )
    expect(ev3.type).toBe('final')
    if (ev3.type !== 'final') return

    expect(ev2.entry.id).toBe(turnId)
    expect(ev3.entry.id).toBe(turnId)
    expect(ev3.entry.startTimeMs).toBe(0)
    expect(ev3.entry.endTimeMs).toBe(5700)
    expect(ev3.entry.text).toBe('Earlier this year I migrated our API to TypeScript.')
    // Earlier emitted snapshots must remain immutable.
    expect(ev1.entry.text).toBe('Earlier this year')
  })

  it('handles multi-sentence interim-to-final transitions without duplicating text', () => {
    const processor = new TranscriptProcessor()
    processor.reset('session-1')

    const [interim1] = processor.processMessage(
      'system',
      {
        type: 'Results',
        start: 1.0,
        duration: 0.8,
        is_final: false,
        channel: { alternatives: [{ transcript: 'Tell me about your role' }] }
      },
      0
    )
    expect(interim1.type).toBe('interim')
    const firstInterimId = interim1.type === 'interim' ? interim1.entry.id : ''

    const [final1] = processor.processMessage(
      'system',
      {
        type: 'Results',
        start: 1.0,
        duration: 1.6,
        is_final: true,
        speech_final: true,
        channel: { alternatives: [{ transcript: 'Tell me about your role.' }] }
      },
      0
    )
    expect(final1.type).toBe('final')
    if (final1.type !== 'final') return

    const [interim2] = processor.processMessage(
      'system',
      {
        type: 'Results',
        start: 3.1,
        duration: 0.9,
        is_final: false,
        channel: { alternatives: [{ transcript: 'Specifically the backend' }] }
      },
      0
    )
    expect(interim2.type).toBe('interim')
    if (interim2.type === 'interim') {
      expect(interim2.entry.id).not.toBe(firstInterimId)
      expect(interim2.entry.text).toBe('Specifically the backend')
    }

    const [final2] = processor.processMessage(
      'system',
      {
        type: 'Results',
        start: 3.1,
        duration: 1.9,
        is_final: true,
        speech_final: true,
        channel: { alternatives: [{ transcript: 'Specifically the backend migration.' }] }
      },
      0
    )
    expect(final2.type).toBe('final')
    if (final2.type === 'final') {
      expect(final2.entry.id).toBe(final1.entry.id)
      expect(final2.entry.text).toBe('Tell me about your role. Specifically the backend migration.')
    }
  })

  it('starts a new block after a meaningful pause or explicit UtteranceEnd', () => {
    const processor = new TranscriptProcessor({ turnPauseThresholdMs: 2_500 })
    processor.reset('session-1')

    const [first] = processor.processMessage(
      'system',
      {
        type: 'Results',
        start: 0.0,
        duration: 2.0,
        is_final: true,
        speech_final: true,
        channel: { alternatives: [{ transcript: 'First question.' }] }
      },
      0
    )
    expect(first.type).toBe('final')
    if (first.type !== 'final') return

    // Pause of 3.0s exceeds 2.5s threshold -> seals first turn and starts a second block.
    const afterPause = processor.processMessage(
      'system',
      {
        type: 'Results',
        start: 5.0,
        duration: 2.0,
        is_final: true,
        speech_final: true,
        channel: { alternatives: [{ transcript: 'Second question after pause.' }] }
      },
      0
    )
    expect(afterPause).toHaveLength(2)
    expect(afterPause[0]).toEqual({
      type: 'utterance_end',
      sessionId: 'session-1',
      source: 'system',
      entryId: first.entry.id
    })
    expect(afterPause[1].type).toBe('final')
    if (afterPause[1].type !== 'final') return
    expect(afterPause[1].entry.id).not.toBe(first.entry.id)

    // Explicit UtteranceEnd seals second turn even if next speech arrives quickly.
    const [sealed] = processor.processMessage('system', { type: 'UtteranceEnd' }, 0)
    expect(sealed).toEqual({
      type: 'utterance_end',
      sessionId: 'session-1',
      source: 'system',
      entryId: afterPause[1].entry.id
    })

    const [third] = processor.processMessage(
      'system',
      {
        type: 'Results',
        start: 7.5,
        duration: 1.5,
        is_final: true,
        speech_final: true,
        channel: { alternatives: [{ transcript: 'Third question.' }] }
      },
      0
    )
    expect(third.type).toBe('final')
    if (third.type === 'final') {
      expect(third.entry.id).not.toBe(afterPause[1].entry.id)
    }
  })

  it('splits turns on speaker transitions (A -> B -> A) even within the pause window', () => {
    const processor = new TranscriptProcessor({ turnPauseThresholdMs: 2_500 })
    processor.reset('session-1')

    const [sys1] = processor.processMessage(
      'system',
      {
        type: 'Results',
        start: 0.0,
        duration: 2.0,
        is_final: true,
        speech_final: true,
        channel: { alternatives: [{ transcript: 'How do you handle caching?' }] }
      },
      0
    )
    expect(sys1.type).toBe('final')
    if (sys1.type !== 'final') return

    // Mic starts after sys1 ended -> seals sys1 immediately.
    const micEvents = processor.processMessage(
      'microphone',
      {
        type: 'Results',
        start: 2.2,
        duration: 1.0,
        is_final: true,
        speech_final: true,
        channel: { alternatives: [{ transcript: 'I use Redis with TTLs.' }] }
      },
      0
    )
    expect(micEvents).toHaveLength(2)
    expect(micEvents[0]).toEqual({
      type: 'utterance_end',
      sessionId: 'session-1',
      source: 'system',
      entryId: sys1.entry.id
    })
    expect(micEvents[1].type).toBe('final')
    if (micEvents[1].type !== 'final') return

    // System resumes at 3.5s (within 2.5s of sys1.endTimeMs=2.0s) -> must start a new turn.
    const sys2Events = processor.processMessage(
      'system',
      {
        type: 'Results',
        start: 3.5,
        duration: 1.5,
        is_final: true,
        speech_final: true,
        channel: { alternatives: [{ transcript: 'What about cache invalidation?' }] }
      },
      0
    )
    expect(sys2Events).toHaveLength(2)
    expect(sys2Events[0]).toEqual({
      type: 'utterance_end',
      sessionId: 'session-1',
      source: 'microphone',
      entryId: micEvents[1].entry.id
    })
    expect(sys2Events[1].type).toBe('final')
    if (sys2Events[1].type === 'final') {
      expect(sys2Events[1].entry.id).not.toBe(sys1.entry.id)
      expect(sys2Events[1].entry.text).toBe('What about cache invalidation?')
    }
  })

  it('keeps overlapping speech from system and microphone independent without splitting either turn', () => {
    const processor = new TranscriptProcessor({ turnPauseThresholdMs: 2_500 })
    processor.reset('session-1')

    const [sys1] = processor.processMessage(
      'system',
      {
        type: 'Results',
        start: 0.0,
        duration: 5.0,
        is_final: true,
        speech_final: false,
        channel: { alternatives: [{ transcript: 'So in our distributed pipeline,' }] }
      },
      0
    )
    expect(sys1.type).toBe('final')
    if (sys1.type !== 'final') return

    // Backchannel overlaps system audio (start 2.0s < sys1.endTimeMs 5.0s) -> must NOT seal sys1.
    const micOverlap = processor.processMessage(
      'microphone',
      {
        type: 'Results',
        start: 2.0,
        duration: 0.6,
        is_final: true,
        speech_final: true,
        channel: { alternatives: [{ transcript: 'Right, makes sense.' }] }
      },
      0
    )
    expect(micOverlap).toHaveLength(1)
    expect(micOverlap[0].type).toBe('final')

    // System continues at 5.2s -> must still merge into sys1.
    const sys2Events = processor.processMessage(
      'system',
      {
        type: 'Results',
        start: 5.2,
        duration: 2.0,
        is_final: true,
        speech_final: true,
        channel: { alternatives: [{ transcript: 'we partition by tenant ID.' }] }
      },
      0
    )
    const sys2 = sys2Events.find((e) => e.type === 'final')
    expect(sys2?.type).toBe('final')
    if (sys2 && sys2.type === 'final') {
      expect(sys2.entry.id).toBe(sys1.entry.id)
      expect(sys2.entry.text).toBe('So in our distributed pipeline, we partition by tenant ID.')
    }
  })

  it('splits turns at soft sentence boundary and enforces hard maximum block length', () => {
    const processor = new TranscriptProcessor({
      softMaxTurnChars: 40,
      maxTurnChars: 65,
      turnPauseThresholdMs: 2_500
    })
    processor.reset('session-1')

    const [s1] = processor.processMessage(
      'microphone',
      {
        type: 'Results',
        start: 0.0,
        duration: 2.0,
        is_final: true,
        speech_final: false,
        channel: { alternatives: [{ transcript: 'This first sentence is long enough here.' }] }
      },
      0
    )
    expect(s1.type).toBe('final')
    if (s1.type !== 'final') return

    // Soft cap met (40 chars) and ends with '.' -> starts new block.
    const softSplit = processor.processMessage(
      'microphone',
      {
        type: 'Results',
        start: 2.2,
        duration: 1.5,
        is_final: true,
        speech_final: false,
        channel: { alternatives: [{ transcript: 'Next paragraph without punctuation' }] }
      },
      0
    )
    expect(softSplit).toHaveLength(2)
    expect(softSplit[0].type).toBe('utterance_end')
    expect(softSplit[1].type).toBe('final')
    if (softSplit[1].type !== 'final') return
    expect(softSplit[1].entry.id).not.toBe(s1.entry.id)

    // Exceeds hard cap (34 + 1 + 35 = 70 > 65) even without terminal punctuation -> starts new block.
    const hardSplit = processor.processMessage(
      'microphone',
      {
        type: 'Results',
        start: 4.0,
        duration: 2.0,
        is_final: true,
        speech_final: false,
        channel: { alternatives: [{ transcript: 'continues far beyond hard character' }] }
      },
      0
    )
    expect(hardSplit).toHaveLength(2)
    expect(hardSplit[0].type).toBe('utterance_end')
    expect(hardSplit[1].type).toBe('final')
    if (hardSplit[1].type === 'final') {
      expect(hardSplit[1].entry.id).not.toBe(softSplit[1].entry.id)
    }
  })

  it('deduplicates repeated segments that were already merged into an ongoing turn', () => {
    const processor = new TranscriptProcessor({ dedupeWindowMs: 750, turnPauseThresholdMs: 2_500 })
    processor.reset('session-1')

    processor.processMessage(
      'system',
      {
        type: 'Results',
        start: 0.0,
        duration: 1.5,
        is_final: true,
        channel: { alternatives: [{ transcript: 'Tell me about' }] }
      },
      0
    )
    const [merged] = processor.processMessage(
      'system',
      {
        type: 'Results',
        start: 1.8,
        duration: 1.2,
        is_final: true,
        channel: { alternatives: [{ transcript: 'your last project.' }] }
      },
      0
    )
    expect(merged.type).toBe('final')
    if (merged.type !== 'final') return
    expect(merged.entry.text).toBe('Tell me about your last project.')

    const duplicate = processor.processMessage(
      'system',
      {
        type: 'Results',
        start: 2.1,
        duration: 1.2,
        is_final: true,
        channel: { alternatives: [{ transcript: 'Your last project.' }] }
      },
      0
    )
    expect(duplicate.some((e) => e.type === 'final')).toBe(false)
    expect(duplicate.some((e) => e.type === 'interim_clear')).toBe(true)
  })

  it('flushes trailing unfinalized interim text and seals open turns on session completion', () => {
    const processor = new TranscriptProcessor({ turnPauseThresholdMs: 2_500 })
    processor.reset('session-1')

    const [final1] = processor.processMessage(
      'microphone',
      {
        type: 'Results',
        start: 0.0,
        duration: 1.5,
        is_final: true,
        channel: { alternatives: [{ transcript: 'I built a desktop app' }] }
      },
      0
    )
    expect(final1.type).toBe('final')
    if (final1.type !== 'final') return

    processor.processMessage(
      'microphone',
      {
        type: 'Results',
        start: 1.8,
        duration: 1.2,
        is_final: false,
        channel: { alternatives: [{ transcript: 'with Electron and SQLite.' }] }
      },
      0
    )

    processor.processMessage(
      'system',
      {
        type: 'Results',
        start: 2.0,
        duration: 1.0,
        is_final: false,
        channel: { alternatives: [{ transcript: 'Sounds great.' }] }
      },
      0
    )

    const flushed = processor.flush()
    const micFinal = flushed.find((e) => e.type === 'final' && e.entry.source === 'microphone')
    const sysFinal = flushed.find((e) => e.type === 'final' && e.entry.source === 'system')
    const ends = flushed.filter((e) => e.type === 'utterance_end')

    expect(micFinal?.type).toBe('final')
    if (micFinal && micFinal.type === 'final') {
      expect(micFinal.entry.id).toBe(final1.entry.id)
      expect(micFinal.entry.text).toBe('I built a desktop app with Electron and SQLite.')
    }
    expect(sysFinal?.type).toBe('final')
    if (sysFinal && sysFinal.type === 'final') {
      expect(sysFinal.entry.text).toBe('Sounds great.')
    }
    expect(ends).toHaveLength(2)

    // Subsequent flush is a no-op.
    expect(processor.flush()).toEqual([])
  })
})
