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
  const open = (item) => { const t = tried()[item.id]; return !item.workYear && !item.noYear && item.title && item.author && !(t && t.key === key(item) && t.until > Date.now()); };

  let running = null, again = false;
  // Ergänzt nur leere Felder. Gibt die Anzahl der ergänzten Medien zurück.
  function fill(pause = 1500) {
    if (running) { again = true; return running; }
    // Mit mehreren offenen Tabs sucht nur einer zur Zeit.
    const alone = pause && navigator.locks ? navigator.locks.request('our-little-library-years', () => work(pause)) : work(pause);
    running = alone.finally(() => { running = null; });
    return running;
  }
  async function work(pause) {
    let filled = 0, errors = 0;
    const wait = (ms) => new Promise((next) => setTimeout(next, ms));
    do {
      again = false;
      for (const { id } of Store.all('items').filter(open)) {
        const item = Store.get('items', id);
        if (!item || !open(item)) continue;
        // Sperrt uns eine Quelle oder fehlt das Netz: immer länger warten (30 Sekunden bis 30 Minuten) und dann von selbst weitermachen.
        let year;
        for (let attempt = 1; attempt <= 2 && year === undefined; attempt++) {
          try { year = await find(item); errors = 0; } catch { await wait(Math.min(pause * 20 * 2 ** errors++, 1800000)); }
        }
        if (year === undefined) { if (navigator.onLine !== false) await later(item, 1); continue; }
        // In der Zwischenzeit kann das Medium geändert oder gelöscht worden sein.
        const now = Store.get('items', id);
        if (!now || !open(now) || key(now) !== key(item)) continue;
        // Der Zeitstempel bleibt: Das Nachtragen darf keine echte Änderung eines anderen Geräts verdrängen.
        if (year) { await Store.save({ items: [{ ...now, workYear: year }] }, { keepTime: true }); filled++; } else await later(now, 30);
        await wait(pause);
      }
    } while (again);
    return filled;
  }

  return { find, fill };
})();
