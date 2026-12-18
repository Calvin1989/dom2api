import { describe, expect, it } from 'vitest';
import { extractSseDeltaText, parseSseStreamText } from '../src/core/sseParser';

describe('sseParser', () => {
  it('parses OpenAI / DeepSeek delta chunks and ignores [DONE] and comments', () => {
    const raw = [
      ': keep-alive',
      '',
      'id: 1',
      'event: message',
      'data: {"id":"cmpl-1","choices":[{"delta":{"content":"Hello "}}]}',
      '',
      'id: 2',
      'data: {"id":"cmpl-1","choices":[{"delta":{"content":"world!"}}]}',
      '',
      'data: [DONE]',
      '',
    ].join('\r\n');

    const parsed = parseSseStreamText(raw);
    expect(parsed.eventCount).toBe(2);
    expect(parsed.text).toBe('Hello world!');
    expect(parsed.events[0]).toEqual({
      id: '1',
      event: 'message',
      data: { id: 'cmpl-1', choices: [{ delta: { content: 'Hello ' } }] },
    });
  });

  it('extracts Anthropic, Gemini, generic delta fields, and multi-line plain-text events', () => {
    expect(
      extractSseDeltaText({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'Anthropic ' } }),
    ).toBe('Anthropic ');
    expect(
      extractSseDeltaText({
        candidates: [{ content: { parts: [{ text: 'Gemini ' }, { text: 'OK' }] } }],
      }),
    ).toBe('Gemini OK');
    expect(extractSseDeltaText({ chunk: 'generic-chunk' })).toBe('generic-chunk');
    expect(extractSseDeltaText([1, 2, 3])).toBe('');

    const multiline = parseSseStreamText('data: line1\ndata: line2\n\n');
    expect(multiline.eventCount).toBe(1);
    expect(multiline.text).toBe('line1\nline2');
  });

  it('caps stored events array at maxEvents while tracking total eventCount', () => {
    const raw = Array.from({ length: 5 }, (_, i) => `data: {"text":"${i}"}`).join('\n\n');
    const parsed = parseSseStreamText(raw, 2);
    expect(parsed.eventCount).toBe(5);
    expect(parsed.events).toHaveLength(2);
    expect(parsed.text).toBe('01234');
  });
});
