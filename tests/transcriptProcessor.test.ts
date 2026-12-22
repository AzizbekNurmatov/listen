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
    expect(duplicate.some((e) => e.type === 'utterance_end')).toBe(true)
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
})
