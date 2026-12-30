// Trägt das Jahr der Erstveröffentlichung (workYear) nach: für neue Entwürfe und gespeicherte Medien.
// Global: Years. Benutzt: Backfill, Books
'use strict';
const Years = (() => {
  // Immer nur eine Anfrage zur Zeit, sonst sperren die Quellen uns kurzzeitig aus.
  let queue = Promise.resolve();
  const find = (draft) => { const result = queue.then(() => Books.firstYear(draft)); queue = result.catch(() => {}); return result; };

  const fill = Backfill.create({
    field: 'workYear', memo: 'yearTried', lock: 'our-little-library-years', pause: 1500, patience: 20, search: find,
    missing: (item) => Boolean(!item.workYear && !item.noYear && item.title && item.author),
    keyOf: (item) => `${item.title}|${item.author}`,
  });

  return { find, fill };
})();
