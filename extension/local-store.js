// Only loaded by the extension panel. Keep one writer across all Chrome
// windows without waiting for a background service worker to wake up.
const BreakoutsStore = (() => {
  const M = BreakoutsModel;
  const key = 'breakouts:v2';
  const shelf = 'savedPosts:v1';
  const prefix = 'history:';
  const isCreator = (handle) => typeof handle === 'string' && M.handlePattern.test(handle);

  async function update(local, command) {
    const data = await local.get(null);
    const settings = M.cleanSettings(data[key]);
    const { action, handle } = command;
    const history = new Map();
    const saved = new Map();
    if (Array.isArray(data[shelf]))
      for (const item of data[shelf]) {
        const entry = M.bookmark(item, item?.savedAt);
        if (entry) saved.set(entry.id, entry);
      }
    const expired = [];
    const changes = {};
    const now = Date.now();
    for (const [k, list] of Object.entries(data)) {
      if (!k.startsWith(prefix)) continue;
      const name = k.slice(prefix.length);
      if (!isCreator(name) || !Array.isArray(list)) {
        if (action === 'clear') expired.push(k);
        continue;
      }
      const valid = M.mergeSamples([], list, now);
      if (!valid.length || action === 'clear' || (action === 'forget' && name === handle)) {
        expired.push(k);
        continue;
      }
      history.set(name, valid);
      // Chrome may return object fields in a different order. Do not write on a read.
      const same =
        valid.length === list.length &&
        valid.every(
          (sample, i) =>
            Object.keys(sample).length === Object.keys(list[i]).length &&
            Object.entries(sample).every(([field, v]) => list[i][field] === v)
        );
      if (!same) changes[k] = valid;
    }
    if (['bookmark', 'unbookmark', 'clearPosts'].includes(action)) {
      if (action === 'clearPosts') saved.clear();
      else if (action === 'unbookmark') saved.delete(command.id);
      else {
        const entry = M.bookmark(command.post, now);
        if (!entry || !settings.enabled) throw Error('Invalid bookmark');
        saved.set(entry.id, entry);
      }
      changes[shelf] = [...saved.values()];
    } else if (action === 'preferences') {
      changes[key] = M.cleanSettings({ ...settings, ...command.patch });
    } else if (action === 'save') {
      if (!settings.enabled || !isCreator(handle) || !Array.isArray(command.samples))
        throw Error('Paused or invalid');
      const list = M.mergeSamples(
        history.get(handle) || [],
        command.samples.slice(0, M.targetSamples + 1),
        now
      );
      if (!M.baseline(list, null, now).median) throw Error('Not enough posts');
      changes[prefix + handle] = list;
      history.set(handle, list);
    }
    // An expiry cleanup failure must not block opening a readable profile.
    // Never silently acknowledge a failed user write or retry a mutation.
    try {
      if (Object.keys(changes).length) await local.set(changes);
      const stale = expired.filter((k) => !(k in changes));
      if (stale.length) await local.remove(stale);
    } catch (error) {
      if (action !== 'read') throw error;
    }
    const current = changes[key] || settings;
    return {
      settings: current,
      history: current.enabled ? [...history] : [],
      saved: current.enabled ? [...saved] : [],
      savedCount: saved.size,
      count: history.size,
      paused: !!(data[key]?.enabled === false || data['breakouts:settings'] || history.size),
    };
  }

  async function execute(command) {
    const local = chrome.storage.local;
    return navigator.locks.request('breakouts:local:v1', () => update(local, command));
  }

  return async (action, fields = {}) => {
    if (action !== 'read') return execute({ ...fields, action });
    for (const delay of [0, 180, 600]) {
      if (delay) await new Promise(resolve => setTimeout(resolve, delay));
      try {
        await chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
        return await execute({ action });
      } catch (cause) {
        if (delay === 600) throw new Error('Local data unavailable', { cause });
      }
    }
  };
})();
