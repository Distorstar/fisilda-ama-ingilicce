import { describe, expect, it } from 'vitest';
import { externalRequests } from '../scripts/net-log.mjs';

const dictionary = 'https://redirector.gvt1.com/edgedl/chrome/dict/en-us-10-2.bdic';
const event = (params: Record<string, unknown>) =>
  JSON.stringify({ params, phase: 1, source: { id: 7, type: 1 }, time: '42', type: 2 });

describe('Çevrimdışı açılış denetimi', () => {
  it('reports a remote URL and a bare remote host', () => {
    expect(externalRequests(`{"params":{"url":"${dictionary}"}}`)).toEqual([dictionary]);
    expect(externalRequests(event({ host: 'redirector.gvt1.com:443' }))).toEqual([
      'redirector.gvt1.com:443',
    ]);
    expect(externalRequests(event({ url: 'wss://example.com/socket' }))).toEqual([
      'wss://example.com/socket',
    ]);
  });

  it.each([
    'fe80::1',
    'fd00::1',
    'dead:beef::1',
    'ab::cd',
    'fe80::1:443',
    'FE80::1%eth0',
    'fe80:0:0:0:0:0:0:1:443',
    '2001:db8::1',
    '8.8.8.8:53',
  ])('reports the bare IP host %s', (host) => {
    expect(externalRequests(event({ host }))).toEqual([host]);
  });

  it('allows loopback and local schemes', () => {
    const log = [
      event({ url: 'http://127.0.0.1:11434/v1/chat/completions' }),
      event({ url: 'http://localhost:1234/v1/models' }),
      event({ url: 'http://[::1]:8080/' }),
      event({ host: 'localhost:5173' }),
      event({ host: '127.0.0.1' }),
      event({ host: '[::1]:11434' }),
      event({ host: '::1' }),
      event({ host: '127.0.0.1:8080' }),
      event({ url: 'file:///opt/Sozyaz/resources/app.asar/out/renderer/index.html' }),
      event({ url: 'devtools://devtools/bundled/inspector.html' }),
      event({ url: 'data:text/html;charset=utf-8,%3Ch1%3E' }),
      event({ url: 'blob:file:///2b6f0cc9-3f0d-4ad8-9a4e-1f2a3b4c5d6e' }),
      event({ url: 'chrome://gpu' }),
      event({ url: 'about:blank' }),
      event({ host: '' }),
    ].join(',\n');
    expect(externalRequests(log)).toEqual([]);
    expect(externalRequests('')).toEqual([]);
  });

  it('reports each offender once, in order of appearance', () => {
    const log = [
      event({ url: dictionary }),
      event({ host: 'redirector.gvt1.com:443' }),
      event({ url: dictionary }),
      event({ host: 'redirector.gvt1.com:443' }),
      event({ url: 'http://127.0.0.1:11434/api/tags' }),
    ].join(',\n');
    expect(externalRequests(log)).toEqual([dictionary, 'redirector.gvt1.com:443']);
  });

  it('reads a log that was cut off mid-object', () => {
    const log = [
      '{"constants":{},"events":[',
      event({ url: dictionary }) + ',',
      event({ host: 'www.gstatic.com:443' }) + ',',
      '{"params":{"url":"https://clients2.goo',
    ].join('\n');
    expect(externalRequests(log)).toEqual([dictionary, 'www.gstatic.com:443']);
  });

  it('decodes escaped characters and ignores other fields', () => {
    const log = [
      String.raw`{"params":{"url":"https:\/\/Example.com\/a?q=\u0022x\u0022",`,
      '"origin":"https://other.example",',
      '"network_anonymization_key":"https://gvt1.com https://gvt1.com",',
      '"hostname":"evil.example"}}',
    ].join('');
    expect(externalRequests(log)).toEqual(['https://Example.com/a?q="x"']);
  });
});
