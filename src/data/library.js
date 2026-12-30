// Regeln der Bibliothek: Suche, Filter, Sortierung, Duplikate, Fortschritt. Kein Bildschirm-Code.
// Global: Library. Benutzt: Store, Format, Isbn
'use strict';
const Library = (() => {
  const PEOPLE = { me: 'K', mother: 'Ani' }; // Kennungen mit vorgegebenem Namen; gelten für Besitzer und Persönliches
  const { plain } = Format;

  // ---- Persönliches (Status, Bewertung, Notizen)
  // Wer die App auf diesem Gerät gerade benutzt; '' heißt: noch nicht gewählt, dann gilt die erste Person.
  const chosen = () => (Object.hasOwn(PEOPLE, Store.meta('person', '')) ? Store.meta('person') : '');
  const person = () => chosen() || 'me';
  // Ein neues Medium gehört erst einmal der Person, die es einträgt.
  async function usePerson(who) { await Store.setMeta('person', who); await Store.setMeta('owner', who); }
  // who festhalten, wenn später gespeichert wird: Inzwischen kann jemand anderes ausgewählt sein, auch in einem anderen Tab.
  const mine = (item, who = person()) => { const id = `${who}:${item.id}`; return Store.get('personal', id) || { id, itemId: item.id, person: who, status: '' }; }; // '' heißt: Status noch offen
  const saveMine = (item, changes, who = person()) => Store.save({ personal: [{ ...mine(item, who), from: '', original: 0, ...changes }] });

  // Einträge aus den importierten Bücherlisten, die unter 'me' gelandet sind, obwohl das Buch 'mother' gehört.
  // Nur unberührte: mit dem Zeitstempel des Imports, auch als `original` nach dem Zurückholen gelöschter Bücher.
  // Frühere Versionen kannten `original` nicht; dort hat ein Zurückgeholtes denselben Zeitstempel wie sein Buch.
  // from: von wem ein Eintrag verschoben wurde. saveMine() leert beides, sobald jemand etwas ändert.
  const LISTED = 1798650166929;
  const OWN = ['rating', 'started', 'finished', 'page', 'minutes', 'percent'];
  const misplaced = () => Store.all('personal').filter((p) => {
    const item = Store.get('items', p.itemId);
    return item?.owner === 'mother' && item.id.startsWith('liste-') && p.id === `me:${item.id}` && !Store.get('personal', `mother:${item.id}`)
      && ['new', ''].includes(p.status) && p.notes && !p.quotes?.length && OWN.every((key) => !p[key]) && (p.from || (p.original || p.updatedAt) <= LISTED || p.updatedAt === item.updatedAt);
  });
  const moved = () => Store.all('personal').filter((p) => p.person === 'mother' && p.from === 'me' && Store.get('items', p.itemId) && !Store.get('personal', `me:${p.itemId}`));
  // Knapp neuer als jede Importdatei: So bleibt auf anderen Geräten gültig, was dort inzwischen jemand geändert hat.
  const move = (rows, who) => Store.save({ personal: rows.flatMap((p) => {
    const updatedAt = Math.max(p.updatedAt, LISTED);
    return [{ ...p, id: `${who}:${p.itemId}`, person: who, from: p.person, updatedAt }, { id: p.id, deleted: true, updatedAt }];
  }) }, { barely: true });
  const movePersonal = () => move(misplaced(), 'mother');
  const movePersonalBack = () => move(moved(), 'me');

  function withStatus(item, own, status) {
    const next = { ...own, status };
    if (status === 'now' || status === 'done') next.started = own.started || (status === 'now' ? Format.today() : '');
    if (status === 'done') next.finished = own.finished || Format.today();
    return next;
  }

  // null, wenn nichts eingetragen ist
  function percent(item, own = mine(item)) {
    if (own.status === 'done') return 100;
    if (item.media === 'ebook') return Number(own.percent) ? Math.min(100, Number(own.percent)) : null;
    const [done, total] = item.media === 'audio' ? [own.minutes, item.runtime] : [own.page, item.pages];
    if (!Number(done) || !Number(total)) return null;
    return Math.min(100, Math.round(done / total * 100));
  }

  // ---- Ausleihe (nur gedruckte Bücher); neueste zuerst, ohne Einträge zu gelöschten Büchern
  const loans = () => Store.all('loans').filter((l) => Store.get('items', l.itemId)).sort((a, b) => String(b.returned || b.since).localeCompare(String(a.returned || a.since)));
  const isLate = (loan) => Boolean(!loan.returned && loan.due && loan.due < Format.today());
  // Auf zwei Geräten eingetragen, kann ein Buch mehrere offene Ausleihen haben: die früheste Rückgabe zuerst.
  const openLoans = (item) => (item.media !== 'book' ? [] : Store.all('loans').filter((l) => l.itemId === item.id && !l.returned)
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')));
  const loanOf = (item) => openLoans(item)[0] || null;
  const borrowers = () => [...new Set(Store.all('loans').map((l) => l.to).filter(Boolean))].sort(compare);
  const lentAs = { out: (i) => loanOf(i), in: (i) => i.media === 'book' && !loanOf(i), late: (i) => { const l = loanOf(i); return l && isLate(l); } };

  // ---- Besitzer
  // Selbst eingetragene Namen; leer heißt: der vorgegebene. Die alten Vorgaben können noch in Sicherungen stehen.
  function names() {
    const n = Store.get('settings', 'names') || {};
    return { me: n.me === 'Ich' ? '' : n.me || '', mother: n.mother === 'Mutter' ? '' : n.mother || '' };
  }
  function people() {
    const n = names();
    return { me: n.me || PEOPLE.me, mother: n.mother || PEOPLE.mother };
  }
  const nameOf = (who = person()) => people()[who];
  const owners = () => ({ ...people(), shared: 'Gemeinsam' });
  const collection = (owner, what = 'Bücher') => (owner === 'shared' ? `Gemeinsame ${what}` : `${what} von ${nameOf(owner)}`);

  // ---- Listenwerte
  const split = (text) => String(text || '').split(/[,;]/).map((t) => t.trim()).filter(Boolean);
  const credits = (first, others) => [first, ...split(others)].filter(Boolean);
  const authors = (item) => credits(item.author, item.authors2);
  const narrators = (item) => credits(item.narrator, item.narrators2);
  const shelvesOf = (item) => (item.shelves || []).map((id) => Store.get('shelves', id)).filter(Boolean);
  const locationName = (l) => (l ? [l.room, l.bookcase, l.compartment].filter(Boolean).join(' · ') : '');
  const locationOf = (item) => locationName(Store.get('locations', item.location));

  // ---- Suche, Filter, Sortierung
  function matches(item, text) {
    const words = plain(text).split(' ').filter(Boolean);
    if (!words.length) return true;
    const isbn = Isbn.clean(text);
    if (isbn.length >= 6 && !/[a-wyz]/i.test(text) && [item.isbn13, item.isbn10].some((i) => i && i.includes(isbn))) return true;
    const hay = plain([item.title, item.subtitle, item.originalTitle, item.author, item.authors2, item.narrator, item.narrators2,
      item.isbn13, item.isbn10, item.asin, item.publisher, item.genre, item.blurb, item.provider,
      owners()[item.owner], collection(item.owner), locationOf(item), ...shelvesOf(item).map((s) => s.name)].join(' '));
    return words.every((w) => hay.includes(w));
  }

  // Autor, Sprecher und Verlag werden getippt: Teile des Namens genügen.
  const anyLike = (values, wanted) => values.some((v) => plain(v).includes(plain(wanted)));
  const unread = (own) => own.status === 'new' || own.status === 'want';

  // f.status 'none': noch kein Status; f.unread: ungelesen oder vorgemerkt
  function passes(item, f) {
    const own = mine(item);
    const year = Number(item.year) || 0, first = Number(item.workYear) || 0;
    return (!f.media || item.media === f.media || (f.media === 'reading' && item.media !== 'audio')) // zum Lesen: gedruckt oder E-Book
      && (!f.owner || item.owner === f.owner)
      && (!f.status || own.status === (f.status === 'none' ? '' : f.status))
      && (!f.unread || unread(own))
      && (!f.genre || split(item.genre).includes(f.genre))
      && (!f.author || anyLike(authors(item), f.author))
      && (!f.narrator || anyLike(narrators(item), f.narrator))
      && (!f.publisher || anyLike([item.publisher], f.publisher))
      && (!f.yearFrom || year >= Number(f.yearFrom))
      && (!f.yearTo || (year > 0 && year <= Number(f.yearTo)))
      && (!f.workFrom || (first !== 0 && first >= Number(f.workFrom)))
      && (!f.workTo || (first !== 0 && first <= Number(f.workTo)))
      && (!f.rating || (own.rating || 0) >= Number(f.rating))
      && (!f.language || item.language === f.language)
      && (!f.condition || item.condition === f.condition)
      && (!f.provider || item.provider === f.provider)
      && (!f.shelf || (item.shelves || []).includes(f.shelf))
      && (!f.location || item.location === f.location)
      && (!f.room || Store.get('locations', item.location)?.room === f.room)
      && (!f.lent || Boolean(lentAs[f.lent]?.(item)))
      && (!f.text || matches(item, f.text));
  }

  const SORTS = {
    added: 'Zuletzt hinzugefügt', edited: 'Zuletzt bearbeitet', az: 'Titel A–Z', za: 'Titel Z–A', author: 'Autor',
    workYear: 'Erstveröffentlichung', year: 'Jahr der Ausgabe', rating: 'Bewertung', runtime: 'Hörbuchlaufzeit',
  };
  const compare = new Intl.Collator('de', { numeric: true, sensitivity: 'base' }).compare;
  const surname = (name) => String(name || '').trim().split(' ').at(-1);
  const byTitle = (a, b) => compare(a.title, b.title);
  const down = (value) => (a, b) => (Number(value(b)) || 0) - (Number(value(a)) || 0) || byTitle(a, b);
  const touched = (item) => Math.max(item.updatedAt || 0, mine(item).updatedAt || 0);
  // Überschrift in der sortierten Liste: Buchstabe oder Jahrzehnt; '' bei anderen Sortierungen
  function heading(item, sort) {
    if (sort === 'workYear') return Number(item.workYear) > 0 ? `${Math.floor(item.workYear / 10) * 10}er` : 'Jahr unbekannt';
    if (!['az', 'za', 'author'].includes(sort)) return '';
    if (sort === 'author' && !item.author) return 'Ohne Autor';
    const first = (sort === 'author' ? surname(item.author) : String(item.title || '').trim()).normalize('NFD').charAt(0).toUpperCase();
    return /\p{L}/u.test(first) ? first : '#';
  }
  const ORDER = {
    added: down((i) => i.createdAt), edited: down(touched), az: byTitle, za: (a, b) => byTitle(b, a),
    // Ohne Autor ans Ende
    author: (a, b) => !a.author - !b.author || compare(surname(a.author), surname(b.author)) || byTitle(a, b),
    workYear: down((i) => i.workYear), year: down((i) => i.year), rating: down((i) => mine(i).rating), runtime: down((i) => i.runtime),
  };
  const list = (filter = {}, sort = 'added') => Store.all('items').filter((i) => passes(i, filter)).sort(ORDER[sort] || ORDER.added);

  // Alle vorkommenden Werte, für die Auswahl im Filter
  function values(pick) {
    return [...new Set(Store.all('items').flatMap(pick).filter(Boolean))].sort(compare);
  }

  // ---- Werke, Ausgaben, Duplikate
  const workKey = (item) => (item.title ? `${plain(item.title)}|${plain(surname(item.author))}` : '');
  const sameWork = (a, b) => Boolean((a.workId && a.workId === b.workId) || (workKey(a) && workKey(a) === workKey(b)));

  function sameEdition(a, b) {
    if (a.media !== b.media) return false;
    if (a.asin && a.asin === b.asin) return true;
    if (a.media === 'ebook' && a.provider && b.provider && a.provider !== b.provider) return false;
    const x = Isbn.of(a), y = Isbn.of(b);
    if (x || y) return x === y;
    return sameWork(a, b) && plain(a.publisher) === plain(b.publisher) && String(a.year || '') === String(b.year || '')
      && plain(a.narrator) === plain(b.narrator);
  }

  // Was von diesem Werk schon da ist: dieselbe Ausgabe, eine andere Ausgabe, die andere Medienart
  // pool: nur diese Medien vergleichen
  function related(item, pool = Store.all('items')) {
    const found = { same: [], edition: [], format: [] };
    for (const other of pool) {
      if (other.id === item.id) continue;
      if (sameEdition(item, other)) found.same.push(other);
      else if (sameWork(item, other)) found[item.media === other.media ? 'edition' : 'format'].push(other);
    }
    return found;
  }

  // Gruppen gleicher Medienart, in denen etwas mehrfach vorhanden ist
  function duplicates() {
    const seen = new Set(), groups = [], byKey = new Map();
    // Gleich sein kann nur, was eine dieser Kennungen teilt. Jedes mit jedem zu vergleichen dauert bei 1000 Büchern Sekunden.
    const keys = (i) => [i.workId && `w${i.workId}`, workKey(i) && `t${workKey(i)}`, i.asin && `a${i.asin}`, Isbn.of(i) && `i${Isbn.of(i)}`].filter(Boolean);
    const items = list({}, 'az');
    for (const item of items) for (const key of keys(item)) byKey.set(key, [...(byKey.get(key) || []), item]);
    for (const item of items) {
      if (seen.has(item.id)) continue;
      const pool = new Set(keys(item).flatMap((key) => byKey.get(key)));
      if (pool.size < 2) continue;
      const { same, edition } = related(item, pool);
      const group = [item, ...same, ...edition].filter((i) => !seen.has(i.id));
      if (group.length < 2) continue;
      group.forEach((i) => seen.add(i.id));
      groups.push({ items: group, sameEdition: group.some((a, n) => group.some((b, m) => n < m && sameEdition(a, b))) });
    }
    return groups;
  }

  // Verknüpft zwei Medien von Hand als dasselbe Werk (zum Beispiel bei verschiedenen Titeln).
  function linkWorks(a, b) {
    const ids = [a.workId, b.workId].filter(Boolean);
    const workId = ids[0] || Store.newId();
    const items = Store.all('items').filter((i) => i.id === a.id || i.id === b.id || (i.workId && ids.includes(i.workId)));
    return Store.save({ items: items.map((i) => ({ ...i, workId })) });
  }
  const unlink = (item) => Store.save({ items: [{ ...item, workId: '' }] });

  // ---- Zahlen für die Startseite
  function counts() {
    const items = Store.all('items');
    const n = (test) => items.filter(test).length;
    const heard = (i) => i.media === 'audio';
    return {
      all: items.length, books: n((i) => i.media === 'book'), ebooks: n((i) => i.media === 'ebook'), audio: n(heard),
      me: n((i) => i.owner === 'me'), mother: n((i) => i.owner === 'mother'), shared: n((i) => i.owner === 'shared'),
      read: n((i) => !heard(i) && mine(i).status === 'done'), unread: n((i) => !heard(i) && unread(mine(i))), open: n((i) => !mine(i).status), now: n((i) => mine(i).status === 'now'),
      heard: n((i) => heard(i) && mine(i).status === 'done'),
      lent: n(loanOf), late: n(lentAs.late),
    };
  }

  // Ungelesenes, das gerade nicht verliehen ist
  function suggestion(filter, notId) {
    const pool = Store.all('items').filter((i) => passes(i, filter) && (unread(mine(i)) || !mine(i).status) && !loanOf(i));
    const other = pool.filter((i) => i.id !== notId);
    const from = other.length ? other : pool;
    return from[Math.floor(Math.random() * from.length)];
  }

  // Ändert viele Medien auf einmal: change(medium) ergibt die neuen Felder. Gelesen wird der Stand von jetzt, nicht der
  // beim Öffnen des Fensters, und gespeichert nur, was sich wirklich ändert. Ergibt { count, undo }.
  async function changeAll(ids, change) {
    const same = (a, b) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');
    const done = [];
    for (const item of ids.map((id) => Store.get('items', id)).filter(Boolean)) {
      const after = Object.fromEntries(Object.entries(change(item)).filter(([key, value]) => !same(item[key], value)));
      if (Object.keys(after).length) done.push({ id: item.id, after, before: Object.fromEntries(Object.keys(after).map((key) => [key, item[key] ?? (key === 'shelves' ? [] : '')])) });
    }
    await Store.save({ items: done.map(({ id, after }) => ({ ...Store.get('items', id), ...after })) });
    // Zurück geht nur, was seitdem niemand anders geändert hat.
    const undo = () => Store.save({ items: done.flatMap(({ id, before, after }) => {
      const now = Store.get('items', id), keys = now ? Object.keys(after).filter((key) => same(now[key], after[key])) : [];
      return keys.length ? [{ ...now, ...Object.fromEntries(keys.map((key) => [key, before[key]])) }] : [];
    }) });
    return { count: done.length, undo };
  }

  async function remove(list) {
    // Der Stand von jetzt, sonst brächte "Rückgängig" einen älteren zurück.
    const items = list.map((i) => Store.get('items', i.id)).filter(Boolean);
    const ids = new Set(items.map((i) => i.id));
    const own = Store.all('personal').filter((p) => ids.has(p.itemId)); // von beiden Personen
    const gone = (rows) => rows.map(({ id }) => ({ id, deleted: true }));
    const lent = Store.all('loans').filter((l) => ids.has(l.itemId));
    await Store.save({ items: gone(items), personal: gone(own), loans: gone(lent) });
    return () => Store.save({ items, personal: own, loans: lent }); // rückgängig machen
  }

  return { loans, openLoans, loanOf, isLate, borrowers, chosen, person, usePerson, mine, saveMine, misplaced, moved, movePersonal, movePersonalBack, withStatus, percent, owners, people, nameOf, names, collection, split, authors, narrators, shelvesOf, locationName, locationOf,
    SORTS, heading, passes, list, values, related, duplicates, linkWorks, unlink, counts, suggestion, changeAll, remove, workKey };
})();
