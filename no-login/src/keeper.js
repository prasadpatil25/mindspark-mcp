// Deletes maps made by this server once they have gone unchanged for 90 days.
//
// One Durable Object per map, woken by its own alarm. It compares the map with how
// it was at the last check, so an edit made in MindSpark counts as much as one made
// from ChatGPT. It cannot see a map being opened: only changes keep a map.
import { roomsFromEnv, fingerprint } from './rooms.js';
import { MapError } from './live-map.js';

const DAY = 24 * 60 * 60 * 1000;
export const KEEP_DAYS = 90;
const CHECK_DAYS = 15;

export class MapKeeper {
  constructor(state, env) { this.storage = state.storage; this.env = env; }

  async fetch(request) {
    const action = new URL(request.url).pathname.slice(1);
    if (action === 'track') {
      const { room, token, print } = await request.json();
      await this.storage.put('map', { room, token, print, changedAt: Date.now() });
      await this.storage.setAlarm(Date.now() + CHECK_DAYS * DAY);
      return new Response(null, { status: 204 });
    }
    if (action === 'tracked') return Response.json({ tracked: !!(await this.storage.get('map')) });
    if (action === 'forget') { await this._forget(); return new Response(null, { status: 204 }); }
    return new Response(null, { status: 404 });
  }

  async _forget() { await this.storage.deleteAlarm(); await this.storage.deleteAll(); }

  async alarm() {
    const rec = await this.storage.get('map');
    if (!rec) return;
    const now = Date.now();
    try {
      const rooms = roomsFromEnv(this.env);
      const res = await rooms._call('GET', rec);
      // Gone already, or its owner signed in and took it over: theirs to keep.
      if ([401, 403, 404].includes(res.status)) return await this._forget();
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const map = await res.json();
      if (map && map.deleted) return await this._forget();
      const print = await fingerprint(map);
      if (print !== rec.print) { rec.print = print; rec.changedAt = now; }
      if (now - rec.changedAt >= KEEP_DAYS * DAY) {
        await rooms.wipe(rec, `This map was deleted after ${KEEP_DAYS} days without changes`);
        return await this._forget();
      }
      await this.storage.put('map', rec);
      await this.storage.setAlarm(Math.min(now + CHECK_DAYS * DAY, rec.changedAt + KEEP_DAYS * DAY));
    } catch (e) {
      // Never drop the record on a failed check, or the map would be kept for good.
      console.warn('map expiry check failed, trying again tomorrow:', e && e.message);
      await this.storage.setAlarm(now + DAY);
    }
  }
}

/** The calls the server makes to a map's keeper. */
export function keeperFromEnv(env) {
  const ask = async (room, action, body) => {
    const stub = env.KEEPER.get(env.KEEPER.idFromName(room));
    const res = await stub.fetch(new Request('https://keeper/' + action, { method: 'POST', body: body && JSON.stringify(body) }));
    if (!res.ok) throw new MapError('The map could not be registered for storage. Try again in a moment.');
    return res;
  };
  return {
    track: (ref, print) => ask(ref.room, 'track', { ...ref, print }),
    tracked: async ref => (await (await ask(ref.room, 'tracked')).json()).tracked,
    forget: ref => ask(ref.room, 'forget')
  };
}
