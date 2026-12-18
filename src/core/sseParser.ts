export interface SseEventItem {
  event?: string;
  id?: string;
  data: unknown;
}

export interface ParsedSsePayload {
  eventCount: number;
  text: string;
  events: SseEventItem[];
}

export function extractSseDeltaText(data: unknown): string {
  if (typeof data === 'string') {
    return data.trim() === '[DONE]' ? '' : data;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return '';
  }

  const obj = data as Record<string, unknown>;

  // 1. OpenAI / DeepSeek / vLLM format
  if (Array.isArray(obj.choices) && obj.choices.length > 0) {
    const c0 = obj.choices[0];
    if (c0 && typeof c0 === 'object' && !Array.isArray(c0)) {
      const choice = c0 as Record<string, unknown>;
      if (choice.delta && typeof choice.delta === 'object' && !Array.isArray(choice.delta)) {
        const deltaContent = (choice.delta as Record<string, unknown>).content;
        if (typeof deltaContent === 'string') return deltaContent;
      }
      if (typeof choice.text === 'string') return choice.text;
      if (choice.message && typeof choice.message === 'object' && !Array.isArray(choice.message)) {
        const msgContent = (choice.message as Record<string, unknown>).content;
        if (typeof msgContent === 'string') return msgContent;
      }
    }
  }

  // 2. Anthropic format: { delta: { text: "..." } }
  if (obj.delta && typeof obj.delta === 'object' && !Array.isArray(obj.delta)) {
    const deltaText = (obj.delta as Record<string, unknown>).text;
    if (typeof deltaText === 'string') return deltaText;
  }

  // 3. Gemini format: { candidates: [{ content: { parts: [{ text: "..." }] } }] }
  if (Array.isArray(obj.candidates) && obj.candidates.length > 0) {
    const cand0 = obj.candidates[0];
    if (cand0 && typeof cand0 === 'object' && !Array.isArray(cand0)) {
      const content = (cand0 as Record<string, unknown>).content;
      if (content && typeof content === 'object' && !Array.isArray(content)) {
        const parts = (content as Record<string, unknown>).parts;
        if (Array.isArray(parts)) {
          const joined = parts
            .map((part) =>
              part && typeof part === 'object' && typeof (part as Record<string, unknown>).text === 'string'
                ? ((part as Record<string, unknown>).text as string)
                : '',
            )
            .join('');
          if (joined) return joined;
        }
      }
    }
  }

  // 4. Generic streaming fields
  for (const key of ['delta', 'text', 'content', 'token', 'chunk']) {
    const val = obj[key];
    if (typeof val === 'string') return val;
  }

  return '';
}

export function parseSseStreamText(raw: string, maxEvents = 500): ParsedSsePayload {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = normalized.split(/\n{2,}/);
  const events: SseEventItem[] = [];
  let eventCount = 0;
  let text = '';

  for (const block of blocks) {
    if (!block.trim()) continue;
    let eventName: string | undefined;
    let eventId: string | undefined;
    const dataLines: string[] = [];

    for (const line of block.split('\n')) {
      if (!line || line.startsWith(':')) continue;
      const colonIdx = line.indexOf(':');
      const field = colonIdx === -1 ? line : line.slice(0, colonIdx);
      const rawValue = colonIdx === -1 ? '' : line.slice(colonIdx + 1).replace(/^ /, '');

      if (field === 'event') {
        eventName = rawValue;
      } else if (field === 'id') {
        eventId = rawValue;
      } else if (field === 'data') {
        dataLines.push(rawValue);
      }
    }

    if (dataLines.length === 0) continue;
    const joinedData = dataLines.join('\n');
    if (joinedData.trim() === '[DONE]') continue;

    eventCount++;
    let parsedData: unknown = joinedData;
    const trimmedData = joinedData.trim();
    if (trimmedData.startsWith('{') || trimmedData.startsWith('[')) {
      try {
        parsedData = JSON.parse(trimmedData);
      } catch {
        parsedData = joinedData;
      }
    }

    text += extractSseDeltaText(parsedData);

    if (events.length < maxEvents) {
      events.push({
        ...(eventName ? { event: eventName } : {}),
        ...(eventId ? { id: eventId } : {}),
        data: parsedData,
      });
    }
  }

  return { eventCount, text, events };
}
