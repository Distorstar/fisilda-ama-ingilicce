import { request } from 'node:http';
import type { AppSettings } from '../../shared/types';
import type { buildCleanupChatMessages } from '../cleanup/smartCleanup';

export const validLocalModel = (model: unknown): model is string =>
  typeof model === 'string' && /^[\w][\w./:-]{0,119}$/.test(model) && !/(?:-|:)cloud$/i.test(model);

export function editLocally(
  provider: Exclude<AppSettings['editor'], 'qwen'>,
  model: string,
  messages: ReturnType<typeof buildCleanupChatMessages>,
): Promise<string> {
  if (!validLocalModel(model)) return Promise.reject(new Error('Invalid model'));
  const body = JSON.stringify({ model, messages, temperature: 0, stream: false, max_tokens: 2048 });
  // Fixed loopback destinations. Never accept a URL, redirect or proxy from the renderer.
  return new Promise((resolve, reject) => {
    const req = request(
      {
        hostname: '127.0.0.1',
        port: provider === 'ollama' ? 11434 : 1234,
        path: '/v1/chat/completions',
        method: 'POST',
        agent: false,
        signal: AbortSignal.timeout(20000),
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
        },
      },
      (res) => {
        const fail = () => {
          reject(new Error('Local editor unavailable'));
          res.destroy();
        };
        if (res.statusCode !== 200) return fail();
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('error', reject);
        res.on('data', (chunk: Buffer) => {
          if ((size += chunk.length) > 65536) return fail();
          chunks.push(chunk);
        });
        res.on('end', () => {
          try {
            const choice = JSON.parse(Buffer.concat(chunks).toString('utf8')).choices?.[0];
            const text = choice?.message?.content;
            if (
              typeof text !== 'string' ||
              !text.trim() ||
              text.length > 16000 ||
              choice.finish_reason === 'length'
            )
              return fail();
            resolve(text.trim());
          } catch {
            fail();
          }
        });
      },
    );
    req.on('error', reject);
    req.end(body);
  });
}
