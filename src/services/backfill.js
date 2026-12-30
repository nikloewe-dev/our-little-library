// Trägt ein leeres Feld bei gespeicherten Medien im Hintergrund nach, eins nach dem anderen.
// Global: Backfill. Benutzt: Store
'use strict';
const Backfill = (() => {
  const DAY = 86400000;
  const wait = (ms) => new Promise((next) => setTimeout(next, ms));

  // field: das Feld. memo: Name der Merkliste vergeblicher Suchen. lock: Name der Sperre zwischen Tabs.
  // missing(medium): fehlt es, und darf gesucht werden? keyOf(medium): wonach gesucht wird; ändert es sich, wird wieder gesucht.
  // search(medium): der Wert, '' wenn es sicher keinen gibt, sonst Fehler. patience: erste Wartezeit nach einem Fehler, in Pausen.
  // Ergibt fill(pause, onfound) -> Anzahl der ergänzten Medien.
  function create({ field, memo, lock, missing, keyOf, search, patience, pause: usual }) {
    // Vergebliche Suchen merken: { Medium: { key, until } }
    const tried = () => Store.meta(memo, {});
    const later = (item, days) => Store.setMeta(memo, { ...tried(), [item.id]: { key: keyOf(item), until: Date.now() + days * DAY } });
    const open = (item) => { const t = tried()[item.id]; return missing(item) && !(t && t.key === keyOf(item) && t.until > Date.now()); };

    let running = null, again = false;
    function fill(pause = usual, onfound = null) {
      if (running) { again = true; return running; }
      // Mit mehreren offenen Tabs sucht nur einer zur Zeit.
      const alone = pause && navigator.locks ? navigator.locks.request(lock, () => work(pause, onfound)) : work(pause, onfound);
      running = alone.finally(() => { running = null; });
      return running;
    }

    async function work(pause, onfound) {
      let filled = 0, errors = 0;
      do {
        again = false;
        for (const { id } of Store.all('items').filter(open)) {
          const item = Store.get('items', id);
          if (!item || !open(item)) continue;
          // Sperrt uns eine Quelle oder fehlt das Netz: immer länger warten (höchstens 30 Minuten) und dann von selbst weitermachen.
          let value;
          for (let attempt = 1; attempt <= 2 && value === undefined; attempt++) {
            try { value = await search(item); errors = 0; } catch { await wait(Math.min(pause * patience * 2 ** errors++, 1800000)); }
          }
          if (value === undefined) { if (navigator.onLine !== false) await later(item, 1); continue; }
          // In der Zwischenzeit kann das Medium geändert oder gelöscht worden sein.
          const now = Store.get('items', id);
          if (!now || !open(now) || keyOf(now) !== keyOf(item)) continue;
          // Der Zeitstempel bleibt: Das Nachtragen darf keine echte Änderung eines anderen Geräts verdrängen.
          if (value) { await Store.save({ items: [{ ...now, [field]: value }] }, { keepTime: true }); filled++; await onfound?.(value); } else await later(now, 30);
          await wait(pause);
        }
      } while (again);
      return filled;
    }
    return fill;
  }

  return { create };
})();
