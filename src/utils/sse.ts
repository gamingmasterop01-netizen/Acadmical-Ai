export async function readSseStream(
  res: Response,
  onEvent: (event: string, data: Record<string, unknown>) => void
): Promise<void> {
  if (!res.body) {
    throw new Error('Streaming response body unavailable.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const processChunk = (raw: string) => {
    const blocks = raw.split(/\r?\n\r?\n/);
    const remainder = blocks.pop() ?? '';

    for (const block of blocks) {
      if (!block.trim()) continue;
      let eventName = 'message';
      const dataLines: string[] = [];

      for (const line of block.split(/\r?\n/)) {
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trim());
        }
      }

      if (dataLines.length === 0) continue;
      try {
        const parsed = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
        onEvent(eventName, parsed);
      } catch {
        // Ignore malformed partial JSON frames
      }
    }

    return remainder;
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    buffer = processChunk(buffer);
  }

  if (buffer.trim()) {
    processChunk(`${buffer}\n\n`);
  }
}
