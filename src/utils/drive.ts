import { readJournal, type Journal } from './runtimeData';
export const scope = 'https://www.googleapis.com/auth/drive.appdata';
const api = 'https://www.googleapis.com/drive/v3';
const filename = 'road40-v1.json';
type Token = { access_token: string; expires_in: number; error?: string };
declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (args: {
            client_id: string;
            scope: string;
            include_granted_scopes: boolean;
            callback: (result: Token) => void;
            error_callback: () => void;
          }) => { requestAccessToken: () => void };
        };
      };
    };
  }
}
export function authorize(clientId: string, requested = scope): Promise<Token> {
  return new Promise((resolve, reject) => {
    const fail = () => reject(Error('Sign-in canceled or unavailable.'));
    if (!window.google) return fail();
    window.google.accounts.oauth2
      .initTokenClient({
        client_id: clientId,
        scope: requested,
        include_granted_scopes: false,
        callback: (r) => (r.access_token && !r.error ? resolve(r) : fail()),
        error_callback: fail,
      })
      .requestAccessToken();
  });
}
export interface Revision {
  id: string;
  description?: string;
}
export function heads(files: Revision[]) {
  const superseded = new Set(files.flatMap((f) => f.description?.split(',') ?? []));
  const current = files
    .filter((f) => !superseded.has(f.id))
    .map((f) => f.id)
    .sort();
  if (files.length && !current.length) throw Error('Invalid Drive history.');
  return current;
}
export function drive(token: string) {
  async function request(url: string, init: RequestInit = {}) {
    const res = await fetch(url, {
      ...init,
      cache: 'no-store',
      credentials: 'omit',
      headers: { ...init.headers, Authorization: 'Bearer ' + token },
    });
    if (!res.ok)
      throw Error(
        res.status === 401
          ? 'Reconnect Google Drive.'
          : 'Drive request failed (' + res.status + '). Local edits retained.',
      );
    return res;
  }
  return {
    async account(): Promise<string> {
      const result = await (await request(api + '/about?fields=user(permissionId)')).json();
      if (!result.user?.permissionId) throw Error('Drive account unavailable.');
      return result.user.permissionId;
    },
    async list() {
      const files: Revision[] = [];
      const params = new URLSearchParams({
        spaces: 'appDataFolder',
        fields: 'nextPageToken,files(id,description)',
        pageSize: '1000',
        q: "trashed=false and name='" + filename + "'",
      });
      for (;;) {
        const page = await (await request(api + '/files?' + params)).json();
        files.push(...page.files);
        if (!page.nextPageToken) break;
        params.set('pageToken', page.nextPageToken);
      }
      return files;
    },
    async read(id: string) {
      const res = await request(api + '/files/' + encodeURIComponent(id) + '?alt=media');
      return readJournal(await res.text());
    },
    // Append, never replace. If two devices write together both versions survive.
    async append(parents: string[], data: Journal): Promise<string> {
      const boundary = 'road40_' + crypto.randomUUID();
      const meta = {
        name: filename,
        parents: ['appDataFolder'],
        description: parents.join(','),
        mimeType: 'application/json',
      };
      const body =
        [meta, data]
          .map(
            (v) =>
              '--' +
              boundary +
              '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' +
              JSON.stringify(v) +
              '\r\n',
          )
          .join('') +
        '--' +
        boundary +
        '--';
      const res = await request(
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
        { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body },
      );
      const { id } = await res.json();
      if (!id) throw Error('Drive did not confirm save.');
      return id;
    },
  };
}
export function commonBase(files: Revision[], a: string, b: string) {
  const links = new Map(files.map((f) => [f.id, f.description?.split(',') ?? []]));
  function ancestors(id: string) {
    const seen = new Set([id]);
    for (const key of seen) for (const parent of links.get(key) ?? []) if (parent) seen.add(parent);
    return seen;
  }
  const theirs = ancestors(b);
  return [...ancestors(a)].find((id) => theirs.has(id));
}
