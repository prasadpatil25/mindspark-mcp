// The MindSpark shared-map API (worker/collab-http.js in the app's repository):
// one room per map, readable by anyone who knows its id and writable with its edit
// token. This is the same storage behind the app's own "Copy edit link", which is
// what lets ChatGPT and people in MindSpark work on one map.
import { MapError } from './live-map.js';

const ROOM_RE = /^[\w.~-]{1,120}$/, TOKEN_RE = /^[\w-]{1,200}$/;
const ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // no 0/o/O, 1/l/I

// Both halves of an edit link are secrets, so they come from the crypto source.
// Bytes past the last whole multiple of the alphabet are dropped: keeping them
// would make some characters likelier than others.
export function secret(prefix, length) {
  const even = 256 - (256 % ALPHABET.length);
  let out = '';
  while (out.length < length)
    for (const b of crypto.getRandomValues(new Uint8Array(length))) if (b < even && out.length < length) out += ALPHABET[b % ALPHABET.length];
  return prefix + out;
}

export async function fingerprint(map) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(map)));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

const NO_MAP = 'There is no map at this link. It may have been deleted, or the link may be incomplete.';

export class Rooms {
  /**
   * @param {{appUrl: string, apiUrl: string, fetch: (req: Request) => Promise<Response>}} opts
   */
  constructor({ appUrl, apiUrl, fetch }) {
    this.appUrl = appUrl.replace(/\/+$/, '');
    this.apiUrl = apiUrl.replace(/\/+$/, '');
    this.fetch = fetch;
  }

  viewUrl({ room }) { return `${this.appUrl}/#shared=${encodeURIComponent(room)}`; }
  editUrl({ room, token }) { return token ? `${this.viewUrl({ room })}:${encodeURIComponent(token)}` : null; }

  /** @returns {{room: string, token: string|null}} */
  parseLink(link) {
    const s = String(link || '').trim().replace(/^<|>$/g, '');
    if (/#view=/.test(s)) throw new MapError('That is a snapshot link: it holds a fixed copy of a map, which cannot be opened or changed here. Open it in MindSpark, choose "Make an editable copy", then share that map with an edit link.');
    const m = /^([^#]*)#shared=([^:\s]+)(?::(\S+))?$/.exec(s);
    let origin = null, room = '', token = null;
    if (m) {
      try {
        origin = new URL(m[1]).origin;
        room = decodeURIComponent(m[2]); token = m[3] ? decodeURIComponent(m[3]) : null;
      } catch { /* reported below */ }
    }
    if (!origin || !ROOM_RE.test(room) || (token && !TOKEN_RE.test(token)))
      throw new MapError(`That is not a MindSpark shared-map link. It should look like ${this.appUrl}/#shared=...`);
    if (origin !== new URL(this.appUrl).origin) throw new MapError(`Only maps shared from ${this.appUrl} can be opened here.`);
    return { room, token };
  }

  async _call(method, { room, token }, body, extra) {
    const headers = { ...extra };
    if (token) headers['X-Edit-Token'] = token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    let res;
    try {
      res = await this.fetch(new Request(`${this.apiUrl}/api/collab/${encodeURIComponent(room)}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }));
    } catch (e) {
      console.warn('shared-map API unreachable:', e && e.message);
      throw new MapError('MindSpark could not be reached. Nothing was changed. Try again in a moment.');
    }
    return res;
  }
  _fail(res) {
    console.warn('shared-map API answered', res.status);
    throw new MapError(`MindSpark answered with an error (HTTP ${res.status}). Try again in a moment.`);
  }

  async create(map, ref) {
    // A room's live-session socket is open to anyone who knows the room's id, which
    // a view link contains, and it can overwrite the map. Maps made here never use
    // it, so this asks for a room without one. The collaboration Worker has to
    // support the header (see "Before deploying" in no-login/README.md).
    const res = await this._call('PUT', ref, map, { 'X-Room-Socket': 'off' });
    if (!res.ok) this._fail(res);
  }
  newRef() { return { room: secret('m', 22), token: secret('e', 24) }; }

  async read(ref) {
    const res = await this._call('GET', ref);
    if (res.status === 404) throw new MapError(NO_MAP);
    if (res.status === 401 || res.status === 403) throw new MapError('The owner of this map has limited it to people who sign in, so it cannot be opened from ChatGPT. They can change that in MindSpark under "Manage access".');
    if (!res.ok) this._fail(res);
    const map = await res.json();
    if (map && map.deleted) throw new MapError('This map was deleted.');
    return map;
  }

  /** @returns {object} the map as the room now has it, with everyone's changes merged */
  async patch(ref, ops) {
    const res = await this._call('PATCH', ref, { ops });
    if (res.status === 401 || res.status === 403) throw new MapError('This link does not allow changes: the edit link is incomplete, or the owner has limited who can edit. Nothing was changed.');
    if (!res.ok) this._fail(res);
    const body = await res.json();
    return body.map;
  }

  /**
   * Replaces the map with an empty placeholder: the room API has no delete, and
   * this leaves none of the map's content in it.
   * @returns {Promise<boolean>} false when the token no longer controls the room
   */
  async wipe(ref, message) {
    const res = await this._call('PUT', ref, {
      v: 1, deleted: true, title: 'Deleted map', color: '#8a8a8a', layout: 'balanced', rootId: 'root', links: [], vars: {},
      nodes: { root: { id: 'root', text: message, parent: null, x: 0, y: 0, side: 'root', color: '#fff' } }
    });
    if (res.status === 401 || res.status === 403) return false;
    if (!res.ok) this._fail(res);
    return true;
  }
}

/** Rooms for a Worker's environment: the service binding when there is one. */
export function roomsFromEnv(env) {
  return new Rooms({
    appUrl: env.MINDSPARK_APP_URL,
    apiUrl: env.MINDSPARK_COLLAB_URL,
    fetch: req => (env.COLLAB_API ? env.COLLAB_API.fetch(req) : fetch(req))
  });
}
