// Trägt das Jahr der Erstveröffentlichung (workYear) nach: für neue Entwürfe und gespeicherte Medien.
// Global: Years. Benutzt: Store, Books
'use strict';
const Years = (() => {
  const DAY = 86400000;
  // Immer nur eine Anfrage zur Zeit, sonst sperren die Quellen uns kurzzeitig aus.
  let queue = Promise.resolve();
  const find = (draft) => { const result = queue.then(() => Books.firstYear(draft)); queue = result.catch(() => {}); return result; };

  // Vergebliche Suchen merken: { Medium: { key, until } }. Mit neuem Titel oder Autor wird wieder gesucht.
  const key = (item) => `${item.title}|${item.author}`;
  const tried = () => Store.meta('yearTried', {});
  const later = (item, days) => Store.setMeta('yearTried', { ...tried(), [item.id]: { key: key(item), until: Date.now() + days * DAY } });
  // Von Hand geleert: nicht wieder füllen.
  const skip = (item) => later(item, 36500);
  const open = (item) => { const t = tried()[item.id]; return !item.workYear && item.title && item.author && !(t && t.key === key(item) && t.until > Date.now()); };

  let running = null, again = false;
  // Ergänzt nur leere Felder. Gibt die Anzahl der ergänzten Medien zurück.
  function fill(pause = 1500) {
    if (running) { again = true; return running; }
    running = work(pause).finally(() => { running = null; });
    return running;
  }
  async function work(pause) {
    let filled = 0, errors = 0;
    do {
      again = false;
      for (const { id } of Store.all('items').filter(open)) {
        const item = Store.get('items', id);
        if (!item || !open(item)) continue;
        let year = '';
        try { year = await find(item); errors = 0; } catch {
          if (navigator.onLine === false || ++errors >= 3) return filled;
          await later(item, 1);
          continue;
        }
        // In der Zwischenzeit kann das Medium geändert oder gelöscht worden sein.
        const now = Store.get('items', id);
        if (!now || now.workYear || key(now) !== key(item)) continue;
        // Der Zeitstempel bleibt: Das Nachtragen darf keine echte Änderung eines anderen Geräts verdrängen.
        if (year) { await Store.save({ items: [{ ...now, workYear: year }] }, { keepTime: true }); filled++; } else await later(now, 30);
        await new Promise((next) => setTimeout(next, pause));
      }
    } while (again);
    return filled;
  }

  return { find, fill, skip };
})();
