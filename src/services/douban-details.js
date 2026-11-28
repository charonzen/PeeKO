export function createDoubanDetailsLoader(lookup, { now = Date.now } = {}) {
  const entries = new Map();
  const load = work => {
    const title = work.title.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const key = JSON.stringify([title, work.year, work.season]);
    const existing = entries.get(key);
    if (existing && (!existing.cached || existing.expiresAt > now())) return existing;

    const pending = Promise.resolve().then(() => lookup(work)).then(result => {
      if (entries.get(key) === pending) {
        if (result?.details?.synopsis && result.expiresAt > now()) {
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
