export function createWorkDetailsLoader(lookup, {
  now = Date.now,
  cacheable = result => Boolean(result?.details?.synopsis),
} = {}) {
  const entries = new Map();
  const load = (work, { refresh = false } = {}) => {
    const title = work.title.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const key = JSON.stringify([title, work.year, work.season]);
    const existing = entries.get(key);
    if (!refresh && existing && (!existing.cached || existing.expiresAt > now())) return existing;

    const pending = Promise.resolve().then(() => lookup(work, { refresh })).then(result => {
      if (entries.get(key) === pending) {
        if (cacheable(result) && result.expiresAt > now()) {
          entries.set(key, { ...result, cached:true });
        } else entries.delete(key);
      }
      return result;
    }, error => {
      if (entries.get(key) === pending) entries.delete(key);
      throw error;
    });
    entries.set(key, pending);
    return pending;
  };
  load.clear = () => entries.clear();
  return load;
}
