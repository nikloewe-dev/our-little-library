// Start, Navigation und Neuzeichnen. Global: App. Benutzt alle anderen Module.
'use strict';
const App = (() => {
  const VIEWS = {
    home: () => Home.view(), library: (a) => ShelfView.view(a), audio: (a) => ShelfView.view(a, { audio: true }), shelves: (a) => Shelves.view(a),
    item: (a) => Detail.view(a), edit: (a) => ItemForm.view(a), new: (a) => ItemForm.viewNew(a), add: (a) => Add.view(a),
    scan: (a) => Scan.view(a), tray: () => Scan.viewTray(), loans: () => Loans.view(), settings: () => Settings.view(), duplicates: () => Settings.viewDuplicates(),
  };
  const TAB = { home: 'home', loans: 'home', library: 'library', item: 'library', edit: 'library', audio: 'audio', shelves: 'shelves', add: 'add', new: 'add', scan: 'add', tray: 'add' };
  const app = { draft: null, fresh: true };
  let current = null, depth = 0;
  const scrolls = {};

  const route = () => { const [name, ...rest] = decodeURIComponent(location.hash.slice(1)).split('/'); return VIEWS[name] ? [name, rest.join('/') || undefined] : ['home']; };
  app.name = () => Store.get('settings', 'names')?.app || Format.APP_NAME;
  app.go = (hash) => { if (location.hash === `#${hash}`) render(false); else location.hash = hash; };
  app.replace = (hash) => { history.replaceState(history.state, '', `#${hash}`); render(false); };
  app.refresh = () => { app.fresh = false; render(true); app.fresh = true; };

  function render(keep) {
    const scroll = scrollY;
    current?.leave?.();
    const [name, arg] = route();
    let view;
    try { view = VIEWS[name](arg); } catch (error) {
      console.error(error);
      view = { title: 'Fehler', back: 'home', node: empty(`Diese Seite konnte nicht angezeigt werden: ${error.message}`) };
    }
    current = view;
    document.title = view.title ? `${view.title} · ${app.name()}` : app.name();
    $('bar').replaceChildren(...[
      view.back ? iconButton('back', 'Zurück', () => (depth > 0 ? history.back() : app.go(view.back))) : null,
      el('span', { className: 'bar-title', textContent: view.title || (name === 'home' ? app.name() : '') }), view.action,
      name !== 'library' && name !== 'audio' && name !== 'edit' && name !== 'new' && !view.action ? iconButton('search', 'Suchen', () => app.go('library/search')) : null,
      name !== 'settings' && !view.action && name !== 'edit' && name !== 'new' ? iconButton('gear', 'Einstellungen', () => app.go('settings')) : null].filter(Boolean));
    $('view').className = keep ? '' : 'enter';
    $('view').replaceChildren(view.node);
    for (const link of document.querySelectorAll('#nav a')) link.toggleAttribute('data-on', link.dataset.tab === TAB[name]);
    $('brand').textContent = app.name();
    scrollTo(0, keep ? scroll : app.fresh ? 0 : scrolls[location.hash] || 0);
    view.ready?.();
  }

  // Beim Zurückgehen bleiben Filter und Position der Liste erhalten.
  let lastHash = location.hash;
  addEventListener('scroll', () => { if (location.hash === lastHash) scrolls[lastHash] = scrollY; }, { passive: true });
  addEventListener('popstate', (e) => {
    const next = e.state?.depth;
    app.fresh = next === undefined;
    if (app.fresh) history.replaceState({ depth: ++depth }, ''); else depth = next;
    lastHash = location.hash;
    for (const box of document.querySelectorAll('dialog[open]')) box.close();
    render(false);
    app.fresh = true;
  });

  // Fehlende Jahre der Erstveröffentlichung im Hintergrund nachtragen
  app.fillYears = async () => {
    const count = await Years.fill().catch(() => 0);
    if (count) toast(`Jahr der Erstveröffentlichung bei ${Format.count(count, 'Medium', 'Medien')} ergänzt.`);
  };

  async function start() {
    for (const link of document.querySelectorAll('#nav a')) link.prepend(icon(link.dataset.icon));
    try { await Store.open(); } catch (error) {
      console.error(error);
      return $('view').replaceChildren(empty('Der Speicher dieses Browsers ist nicht verfügbar. Im privaten Modus kann die App nichts speichern.'));
    }
    history.scrollRestoration = 'manual';
    if (history.state?.depth === undefined) history.replaceState({ depth: 0 }, ''); else depth = history.state.depth;
    render(false);
    setTimeout(app.fillYears, 3000);
    // Bittet den Browser, die Bibliothek nicht von selbst aufzuräumen.
    navigator.storage?.persist?.().catch(() => {});
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  addEventListener('DOMContentLoaded', start);
  return app;
})();
