import { it, expect, vi, afterEach } from 'vitest';
import { drive, heads, commonBase } from './drive';
afterEach(() => vi.unstubAllGlobals());
it('preserves two simultaneous writes until a merge acknowledges both', () => {
  const files = [
    { id: 'start' },
    { id: 'phone', description: 'start' },
    { id: 'mac', description: 'start' },
  ];
  expect(heads(files)).toEqual(['mac', 'phone']);
  expect(commonBase(files, 'mac', 'phone')).toBe('start');
  expect(heads([...files, { id: 'merged', description: 'phone,mac' }])).toEqual(['merged']);
});
it('limits listing to app data and follows pagination', async () => {
  const mock = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ files: [{ id: 'a' }], nextPageToken: 'next' }))
    .mockResolvedValueOnce(Response.json({ files: [{ id: 'b', description: 'a' }] }));
  vi.stubGlobal('fetch', mock);
  expect(heads(await drive('mock').list())).toEqual(['b']);
  expect(mock.mock.calls[1][0]).toContain('spaces=appDataFolder');
  expect(mock.mock.calls[1][0]).toContain('pageToken=next');
});
it('writes only a journal to the hidden app folder, never to an existing revision', async () => {
  const mock = vi.fn().mockResolvedValue(Response.json({ id: 'new' }));
  vi.stubGlobal('fetch', mock);
  const journal = { '2027-01-05': { weight: 170 } };
  expect(await drive('mock').append(['parent'], journal)).toBe('new');
  const [url, req] = mock.mock.calls[0];
  expect(url).toContain('uploadType=multipart');
  expect(req.method).toBe('POST');
  expect(req.body).toContain('"parents":["appDataFolder"]');
  expect(req.body).toContain(JSON.stringify(journal));
  expect(req.body).not.toContain('mock');
});
it('stops on expired access or malformed Drive records', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(new Response('', { status: 401 }))
      .mockResolvedValueOnce(Response.json({ bad: {} })),
  );
  await expect(drive('mock').list()).rejects.toThrow('Reconnect');
  await expect(drive('mock').read('x')).rejects.toThrow('Invalid');
});
