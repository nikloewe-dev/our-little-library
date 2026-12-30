// Datenbank auf diesem Gerät (IndexedDB) und die Sicherungsdatei.
// Global: Store. Benutzt kein anderes Modul. Aufbau der Daten: siehe CLAUDE.md
'use strict';
const Store = (() => {
  const TABLES = ['items', 'personal', 'loans', 'shelves', 'locations', 'settings', 'covers', 'meta'];
  const SHARED = ['items', 'personal', 'loans', 'shelves', 'locations', 'settings']; // in der Sicherung
  const FORMAT = 'our-little-library';
  const data = Object.fromEntries(TABLES.map((t) => [t, new Map()]));
  let coverKeys = new Set();
  let db;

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
    db = await wrap(req);
    db.onversionchange = () => db.close();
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

  // changes: { items: [...], shelves: [...] }. Alles wird gespeichert oder nichts.
  function write(changes) {
    const names = Object.keys(changes).filter((t) => changes[t].length);
    if (!names.length) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(names, 'readwrite');
      for (const t of names) for (const row of changes[t]) tx.objectStore(t).put(row);
      tx.oncomplete = () => {
        for (const t of names) for (const row of changes[t]) (t === 'covers' ? coverKeys.add(row.id) : data[t].set(row.id, row));
        resolve();
      };
      tx.onerror = tx.onabort = () => reject(tx.error || new Error('Speichern nicht möglich.'));
    });
  }

  // Eine Änderung des Benutzers: bekommt einen neuen Zeitstempel.
  // keepTime: nur für automatisch Ergänztes, das beim Zusammenführen nicht als neuer gelten soll.
  function save(changes, { keepTime = false } = {}) {
    if (keepTime) return write(changes);
    const now = Date.now();
    const stamped = {};
    for (const [t, rows] of Object.entries(changes)) {
      stamped[t] = rows.map((row) => ({ ...row, updatedAt: Math.max(now, (data[t].get(row.id)?.updatedAt || 0) + 1) }));
    }
    return write(stamped);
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
    const file = { app: FORMAT, version: 2, createdAt: new Date().toISOString() };
    for (const t of SHARED) file[t] = [...data[t].values()];
    const own = [...new Set(all('items').map((i) => i.cover).filter((c) => c && !/^https?:/.test(c) && coverKeys.has(c)))];
    file.covers = [];
    for (const id of own) file.covers.push({ id, data: await cover(id) });
    return file;
  }

  const validRow = (row) => row && typeof row === 'object' && typeof row.id === 'string' && Number.isFinite(row.updatedAt);

  // Führt eine Sicherung mit den Daten dieses Geräts zusammen: Bei jedem Eintrag gilt die neuere Fassung.
  async function restore(file) {
    if (file?.app !== FORMAT || !Array.isArray(file.items)) throw new Error('Das ist keine Sicherungsdatei dieser App.');
    // Version 2 kennt E-Books und Ausleihen. Die Daten sind sonst gleich, ältere Dateien passen unverändert.
    if (file.version > 2) throw new Error('Diese Datei stammt aus einer neueren Version. Bitte zuerst die App aktualisieren.');
    const result = { added: 0, updated: 0, removed: 0 };
    const changes = {};
    // Eine falsch gehende Uhr darf einen Eintrag nicht für immer zum neuesten machen.
    const latest = Date.now() + 86400000;
    for (const t of SHARED) {
      changes[t] = [];
      for (const row of Array.isArray(file[t]) ? file[t] : []) {
        if (!validRow(row)) continue;
        const old = data[t].get(row.id);
        const updatedAt = Math.min(row.updatedAt, latest);
        if (old && old.updatedAt >= updatedAt) continue;
        changes[t].push({ ...row, updatedAt });
        if (t !== 'items') continue;
        if (row.deleted) { if (old && !old.deleted) result.removed++; } else if (old && !old.deleted) result.updated++;
        else result.added++;
      }
    }
    changes.covers = (Array.isArray(file.covers) ? file.covers : [])
      .filter((c) => typeof c?.id === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(c.data) && !coverKeys.has(c.id));
    await write(changes);
    return result;
  }

  return { open, reload, save, all, get, remove, meta, setMeta, hasCover, cover, putCover, dropCover, backup, restore, newId };
})();
