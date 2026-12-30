// Trägt fehlende Cover nach, aber nur zur genauen Ausgabe: Ohne ISBN gibt es keins.
// Über Titel und Autor zu suchen wäre geraten; die meisten Werke haben viele Ausgaben.
// Global: Covers. Benutzt: Store, Isbn, Books
'use strict';
const Covers = (() => {
  const DAY = 86400000;
  const isbnOf = (item) => Isbn.to13(item.isbn13) || Isbn.to13(item.isbn10);
  // Vergebliche Suchen merken: { Medium: { key, until } }. Mit einer neuen ISBN wird wieder gesucht.
  const tried = () => Store.meta('coverTried', {});
  const later = (item, days) => Store.setMeta('coverTried', { ...tried(), [item.id]: { key: isbnOf(item), until: Date.now() + days * DAY } });
  const open = (item) => { const t = tried()[item.id]; return !item.cover && !item.noCover && Boolean(isbnOf(item)) && !(t && t.key === isbnOf(item) && t.until > Date.now()); };

  let running = null, again = false;
  // onfound(adresse) nach jedem ergänzten Cover. Gibt die Anzahl zurück.
  // Open Library erlaubt etwa 100 Cover in fünf Minuten, daher die Pause.
  function fill(onfound, pause = 4000) {
    if (running) { again = true; return running; }
    const alone = pause && navigator.locks ? navigator.locks.request('our-little-library-covers', () => work(onfound, pause)) : work(onfound, pause);
    running = alone.finally(() => { running = null; });
    return running;
  }
  async function work(onfound, pause) {
    let filled = 0, errors = 0;
    const wait = (ms) => new Promise((next) => setTimeout(next, ms));
    do {
      again = false;
      for (const { id } of Store.all('items').filter(open)) {
        const item = Store.get('items', id);
        if (!item || !open(item)) continue;
        let url;
        for (let attempt = 1; attempt <= 2 && url === undefined; attempt++) {
          try { url = await Books.coverByIsbn(isbnOf(item)); errors = 0; } catch { await wait(Math.min(pause * 8 * 2 ** errors++, 1800000)); }
        }
        if (url === undefined) { if (navigator.onLine !== false) await later(item, 1); continue; }
        // In der Zwischenzeit kann das Medium geändert oder gelöscht worden sein.
        const now = Store.get('items', id);
        if (!now || !open(now) || isbnOf(now) !== isbnOf(item)) continue;
        if (url) { await Store.save({ items: [{ ...now, cover: url }] }, { keepTime: true }); filled++; await onfound?.(url); } else await later(now, 30);
        await wait(pause);
      }
    } while (again);
    return filled;
  }

  return { fill };
})();
