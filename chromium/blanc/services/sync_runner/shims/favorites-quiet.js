// Appended inside the pinned sync module, for a tag whose Sync uploads Favorites
// after every download. An upload makes every other open device download them,
// so two devices with nothing to say went on in turn (bnfy/blanc#2185). This is
// shipping's own rule, word for word; the bundle leaves it out for a tag that
// has it.
{
  /** The date a merge or a delete is compared by: when a favorite was last
   * edited. One saved before edits were dated goes by when it was added, not by
   * 0, which would let any delete remove it. */
  const favoriteClock = (it) => (Number.isFinite(it.updatedAt) ? it.updatedAt : (Number.isFinite(it.addedAt) ? it.addedAt : 0));

  /** Whether the account's Favorites already say everything |local|, merged with
   * them, does. Any upload makes every other open device download the store, so
   * one goes up only for what another device would take from it: a favorite or a
   * delete it lacks, a newer one, or an icon where it has none; or to take out
   * a favorite the merge removed, whose delete may have expired in that same
   * merge and would let the favorite back in on the next. Merges keep
   * their own side when dates are equal, so any other difference (an id, another
   * icon, the order) would only be sent back and forth. */
  function favoritesUpToDate(local, remote) {
    if (!Array.isArray(remote?.items) || !Array.isArray(remote.tombstones)) return false;
    const saved = new Map(remote.items.filter((it) => typeof it?.url === 'string').map((it) => [it.url, it]));
    const deletes = new Map();
    for (const t of remote.tombstones) if (typeof t?.url === 'string' && t.deletedAt >= (deletes.get(t.url) ?? 0)) deletes.set(t.url, t.deletedAt);
    const kept = new Set(local.items.map((it) => it.url));
    return [...saved.keys()].every((url) => kept.has(url)) && local.items.every((it) => {
      const there = saved.get(it.url);
      return !!there && favoriteClock(there) >= favoriteClock(it) && (!it.favicon || !!there.favicon);
    }) && local.tombstones.every((t) => deletes.get(t.url) >= t.deletedAt);
  }

  STORES.find(store => store.name === 'bookmarks').equals = favoritesUpToDate;
}
