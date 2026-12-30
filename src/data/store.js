// Datenbank auf diesem Gerät (IndexedDB) und die Sicherungsdatei.
// Global: Store. Benutzt kein anderes Modul. Aufbau der Daten: siehe CLAUDE.md
'use strict';
const Store = (() => {
  const TABLES = ['items', 'personal', 'loans', 'shelves', 'locations', 'settings', 'covers', 'meta'];
  const SHARED = ['items', 'personal', 'loans', 'shelves', 'locations', 'settings']; // in der Sicherung
  const FORMAT = 'our-little-library';
  const data = Object.fromEntries(TABLES.map((t) => [t, new Map()]));
  let coverKeys = new Set();
  let db, channel, stale = false;
  const events = { onchange: null, onstale: null }; // setzt main.js: anderer Tab hat gespeichert / neuere Version läuft

  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  const wrap = (req) => new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  async function open(name = 'our-little-library') {
    // Version 2: Tabelle für die Ausleihe. Fehlende Tabellen kommen dazu, vorhandene bleiben unberührt.
    const req = indexedDB.open(name, 2);
    req.onupgradeneeded = () => {
      for (const t of TABLES) if (!req.result.objectStoreNames.contains(t)) req.result.createObjectStore(t, { keyPath: 'id' });
    };
    const opened = await wrap(req);
    db?.close();
    db = opened;
    stale = false;
    db.onversionchange = () => { stale = true; db.close(); events.onstale?.(); };
    // Jeder Tab hält eine eigene Kopie im Speicher; Änderungen der anderen kommen hier an.
    channel?.close();
    channel = new BroadcastChannel(name);
    channel.onmessage = ({ data: changes }) => { remember(changes); events.onchange?.(changes); };
    await reload();
  }

  async function reload() {
    for (const t of TABLES) {
      const table = db.transaction(t).objectStore(t);
      // Coverbilder sind groß und werden erst beim Anzeigen gelesen.
      if (t === 'covers') coverKeys = new Set(await wrap(table.getAllKeys()));
      else data[t] = new Map((await wrap(table.getAll())).map((row) => [row.id, row]));
    }
  }

  function remember(changes) {
    for (const [t, rows] of Object.entries(changes)) for (const row of rows) {
      if (t === 'covers') coverKeys.add(row.id);
      else if (!(row.updatedAt < data[t].get(row.id)?.updatedAt)) data[t].set(row.id, row);
    }
  }

  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  // Überträgt nur, was sich gegenüber der eigenen Kopie geändert hat, auf den Stand in der Datenbank.
  // So geht nichts verloren, was ein anderer Tab inzwischen gespeichert hat.
  function mergeInto(stored, known, row, keepTime) {
    if (!stored || row.deleted) return row;
    const next = { ...stored };
    for (const key of new Set([...Object.keys(known || {}), ...Object.keys(row)])) {
      if (key === 'updatedAt' || same(known?.[key], row[key])) continue;
      if (keepTime && stored[key]) continue;
      if (key in row) next[key] = row[key]; else delete next[key];
    }
    next.updatedAt = keepTime ? stored.updatedAt : Math.max(row.updatedAt, stored.updatedAt + 1);
    return next;
  }

  // changes: { items: [...], shelves: [...] }. Alles wird gespeichert oder nichts.
  // merge: { keepTime } gleicht jede Zeile mit der Datenbank ab, ohne wird sie ersetzt.
  function write(changes, merge) {
    if (stale) return Promise.reject(new Error('Die App wurde in einem anderen Tab aktualisiert. Bitte lade diese Seite neu.'));
    const names = Object.keys(changes).filter((t) => changes[t].length);
    if (!names.length) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(names, 'readwrite');
      const written = Object.fromEntries(names.map((t) => [t, []]));
      for (const t of names) {
        const table = tx.objectStore(t);
        for (const row of changes[t]) {
          const put = (final) => { table.put(final); written[t].push(final); };
          if (merge) { const known = data[t].get(row.id) || (t === 'personal' ? { status: '' } : undefined); table.get(row.id).onsuccess = (e) => put(mergeInto(e.target.result, known, row, merge.keepTime)); } else put(row);
        }
      }
      tx.oncomplete = () => {
        remember(written);
        // Bilder sind groß; die anderen Tabs brauchen nur die Schlüssel.
        channel?.postMessage({ ...written, ...(written.covers ? { covers: written.covers.map(({ id }) => ({ id })) } : {}) });
        resolve();
      };
      tx.onerror = tx.onabort = () => reject(tx.error || new Error('Speichern nicht möglich.'));
    });
  }

  // Eine Änderung des Benutzers: bekommt einen neuen Zeitstempel.
  // keepTime: nur für automatisch Ergänztes, das beim Zusammenführen nicht als neuer gelten soll.
  // barely: knapp neuer als das Bisherige statt mit der Zeit von jetzt. Für Umgeräumtes, das keine echte Änderung verdrängen soll.
  function save(changes, { keepTime = false, barely = false } = {}) {
    if (keepTime) return write(changes, { keepTime });
    const now = Date.now();
    const stamped = {};
    for (const [t, rows] of Object.entries(changes)) {
      stamped[t] = rows.map((row) => ({ ...row, updatedAt: Math.max(barely ? (row.updatedAt || 0) + 1 : now, (data[t].get(row.id)?.updatedAt || 0) + 1) }));
    }
    return write(stamped, {});
  }

  const all = (t) => [...data[t].values()].filter((row) => !row.deleted);
  const get = (t, id) => { const row = data[t].get(id); return row && !row.deleted ? row : undefined; };
  // Gelöschtes bleibt als Vermerk stehen, damit eine ältere Datei es nicht zurückbringt.
  const remove = (t, ids) => save({ [t]: ids.map((id) => ({ id, deleted: true })) });

  const meta = (key, fallback) => data.meta.get(key)?.value ?? fallback; // nur auf diesem Gerät
  const setMeta = (key, value) => write({ meta: [{ id: key, value }] });

  const hasCover = (key) => coverKeys.has(key);
  const cover = async (key) => (await wrap(db.transaction('covers').objectStore('covers').get(key)))?.data;
  const putCover = (key, image) => write({ covers: [{ id: key, data: image }] });
  function dropCover(key) {
    if (!coverKeys.has(key) || all('items').some((i) => i.cover === key)) return Promise.resolve();
    coverKeys.delete(key);
    return wrap(db.transaction('covers', 'readwrite').objectStore('covers').delete(key));
  }

  async function backup() {
    await reload(); // Stand der anderen Tabs
    const file = { app: FORMAT, version: 2, createdAt: new Date().toISOString() };
    for (const t of SHARED) file[t] = [...data[t].values()];
    const own = [...new Set(all('items').map((i) => i.cover).filter((c) => c && !/^https?:/.test(c) && coverKeys.has(c)))];
    file.covers = [];
    for (const id of own) file.covers.push({ id, data: await cover(id) });
    return file;
  }

  // Eine Sicherung kann von Hand geändert oder beschädigt sein: falsche Feldarten würden Seiten unbrauchbar machen.
  const NUMBERS = ['createdAt', 'updatedAt', 'original', 'pages', 'runtime', 'page', 'minutes', 'percent', 'rating'];
  const CHOICES = { media: ['book', 'ebook', 'audio'], owner: ['me', 'mother', 'shared'], status: ['new', 'now', 'done', 'stopped', 'want', ''] };
  const text = (value) => (['string', 'number'].includes(typeof value) ? String(value) : '');
  function repair(row, t) {
    if (row.deleted) return { id: row.id, deleted: true, updatedAt: row.updatedAt };
    const next = {};
    for (const [key, value] of Object.entries(row)) {
      if (NUMBERS.includes(key)) next[key] = Number(value) || 0;
      else if (key === 'shelves') next[key] = Array.isArray(value) ? value.filter((v) => typeof v === 'string') : [];
      else if (key === 'quotes') next[key] = Array.isArray(value) ? value.filter((q) => q && typeof q === 'object').map((q) => ({ id: text(q.id) || newId(), text: text(q.text), where: text(q.where), comment: text(q.comment) })) : [];
      else if (key === 'noYear' || key === 'noCover') next[key] = value === true;
      else if (CHOICES[key]) next[key] = CHOICES[key].includes(value) ? value : CHOICES[key][0];
      else next[key] = text(value);
    }
    if (t === 'items') return { ...next, media: next.media || 'book', owner: next.owner || 'me', shelves: next.shelves || [], title: next.title || 'Ohne Titel' };
    const defaults = { personal: { status: '' }, loans: { to: '', since: '', due: '', returned: '' }, shelves: { name: '' } };
    return { ...defaults[t], ...next };
  }

  const validRow = (row) => row && typeof row === 'object' && typeof row.id === 'string' && Number.isFinite(row.updatedAt);

  // Führt eine Sicherung mit den Daten dieses Geräts zusammen: Bei jedem Eintrag gilt die neuere Fassung.
  // Medien, die hier nach dem Stand der Datei gelöscht wurden, bleiben gelöscht und werden als `deleted` gezählt.
  // revive: holt auch sie zurück, knapp neuer als der Löschvermerk: So gelten sie auch auf anderen Geräten,
  // verdrängen dort aber nichts, was nach dem Löschen geändert wurde.
  async function restore(file, { revive = false } = {}) {
    if (file?.app !== FORMAT || !Array.isArray(file.items)) throw new Error('Das ist keine Sicherungsdatei dieser App.');
    // Version 2 kennt E-Books und Ausleihen. Die Daten sind sonst gleich, ältere Dateien passen unverändert.
    if (file.version > 2) throw new Error('Diese Datei stammt aus einer neueren Version. Bitte zuerst die App aktualisieren.');
    await reload(); // Stand der anderen Tabs
    const result = { added: 0, updated: 0, revived: 0, removed: 0, same: 0, deleted: 0, unreadable: 0 };
    const changes = {};
    // Was zu einem zurückgeholten Medium gehört, kommt mit, auch wenn der Löschvermerk dafür neuer ist.
    const back = { items: new Set(), shelves: new Set(), locations: new Set() };
    const belongs = (t, row) => (t === 'personal' || t === 'loans' ? back.items.has(row.itemId) : !!back[t]?.has(row.id));
    // Eine falsch gehende Uhr darf einen Eintrag nicht für immer zum neuesten machen.
    const latest = Date.now() + 86400000;
    for (const t of SHARED) {
      changes[t] = [];
      for (const row of Array.isArray(file[t]) ? file[t] : []) {
        if (!validRow(row)) { if (t === 'items') result.unreadable++; continue; }
        const old = data[t].get(row.id);
        let original = row.original, updatedAt = Math.min(row.updatedAt, latest);
        const gone = old?.deleted && !row.deleted;
        if (old && old.updatedAt >= updatedAt) {
          if (!gone || !(t === 'items' ? revive : belongs(t, row))) {
            if (t === 'items' && !row.deleted) result[gone ? 'deleted' : 'same']++;
            continue;
          }
          original ||= row.updatedAt; // damit erkennbar bleibt, dass der Inhalt der alte ist
          updatedAt = old.updatedAt + 1;
        }
        const next = repair({ ...row, updatedAt, ...(t === 'personal' && original ? { original } : {}) }, t);
        changes[t].push(next);
        if (t !== 'items') continue;
        if (row.deleted) { if (old && !old.deleted) result.removed++; } else if (gone) {
          result.revived++;
          back.items.add(next.id);
          for (const id of next.shelves) back.shelves.add(id);
          if (next.location) back.locations.add(next.location);
        } else result[old ? 'updated' : 'added']++;
      }
    }
    const used = new Set([...all('items'), ...changes.items].map((i) => i.cover));
    changes.covers = (Array.isArray(file.covers) ? file.covers : [])
      .filter((c) => used.has(c?.id) && typeof c.id === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(c.data) && !coverKeys.has(c.id));
    await write(changes);
    return result;
  }

  return { events, open, reload, save, all, get, remove, meta, setMeta, hasCover, cover, putCover, dropCover, backup, restore, newId };
})();
