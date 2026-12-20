import { vi, it, expect } from 'vitest';
import { EventEmitter } from 'node:events';
import { request } from 'node:http';
import { editLocally } from '../src/main/ml/localEditor';
vi.mock('node:http', () => ({ request: vi.fn() }));
const mock = vi.mocked(request);
function respond(code: number, body: string) {
  const req = Object.assign(new EventEmitter(), { end: vi.fn() });
  const res = Object.assign(new EventEmitter(), { statusCode: code, destroy: vi.fn() });
  mock.mockImplementationOnce(((_opts: unknown, cb: (r: typeof res) => void) => {
    req.end.mockImplementation(() => {
      cb(res);
      res.emit('data', Buffer.from(body));
      res.emit('end');
    });
    return req;
  }) as unknown as typeof request);
  return req;
}
it.each([
  ['ollama', 11434],
  ['lmstudio', 1234],
] as const)('contacts only %s loopback', async (provider, port) => {
  const req = respond(200, JSON.stringify({ choices: [{ message: { content: 'Hello.' } }] }));
  expect(await editLocally(provider, 'my-model:7b', [])).toBe('Hello.');
  expect(mock).toHaveBeenLastCalledWith(
    expect.objectContaining({
      hostname: '127.0.0.1',
      path: '/v1/chat/completions',
      method: 'POST',
      port,
    }),
    expect.any(Function),
  );
  expect(req.end).toHaveBeenCalledOnce();
});
it('rejects redirects, oversized output, truncated and invalid replies', async () => {
  for (const [status, body] of [
    [302, ''],
    [200, 'x'.repeat(66000)],
    [200, '{}'],
    [200, '{"choices":[{"finish_reason":"length","message":{"content":"cut"}}]}'],
  ] as const) {
    respond(status, body);
    await expect(editLocally('ollama', 'qwen3:8b', [])).rejects.toThrow();
  }
});
