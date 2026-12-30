// Einstellungen, Sicherung, Standorte, Duplikate.
// Global: Settings. Benutzt: ExcelExport, MatchScan, Store, Library, Parts, Cover, Format, dom.js, App
'use strict';
const Settings = (() => {
  async function saveBackup() {
    try {
      saveFile(new Blob([JSON.stringify(await Store.backup())], { type: 'application/json' }), `our-little-library-${Format.today()}.json`);
      await Store.setMeta('lastBackup', Date.now());
      App.refresh();
      toast('Die Sicherung liegt bei deinen Downloads.');
    } catch (error) { toast(`Sicherung nicht möglich: ${error.message}`); }
  }

  async function loadBackup(file) {
    if (!file) return;
    try {
      const r = await Store.restore(JSON.parse(await file.text()));
      App.refresh();
      setTimeout(App.fillGaps, 5000);
      toast(r.added + r.updated + r.removed ? `Zusammengeführt: ${r.added} neu, ${r.updated} aktualisiert, ${r.removed} gelöscht.` : 'Alle Medien dieser Datei waren schon auf dem neuesten Stand.');
    } catch (error) { toast(error instanceof SyntaxError ? 'Diese Datei ist beschädigt oder keine Sicherung.' : error.message); }
  }

  async function removeLocation(location) {
    const used = Library.list({ location: location.id }).length;
    if (!await ask('Standort löschen?', `„${Library.locationName(location)}“ wird gelöscht.${used ? ` ${Format.count(used, 'Buch hat', 'Bücher haben')} danach keinen Standort mehr.` : ''}`, 'Löschen', 'danger')) return;
    await Store.remove('locations', [location.id]);
    App.refresh();
  }

  function view() {
    const names = Library.names(), appName = App.name();
    const me = input({ value: names.me, maxLength: 30, placeholder: 'Ich' }), mother = input({ value: names.mother, maxLength: 30, placeholder: 'Mutter' }), app = input({ value: appName, maxLength: 40 });
    const save = el('form', { onsubmit: async (e) => {
      e.preventDefault();
      await Store.save({ settings: [{ id: 'names', me: me.value.trim(), mother: mother.value.trim(), app: app.value.trim() }] });
      App.refresh();
      toast('Gespeichert.');
    } }, field('Dein Name', me), field('Name der zweiten Person', mother), field('Name der App', app), el('button', { className: 'button primary', textContent: 'Speichern' }));

    const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
    file.onchange = () => { loadBackup(file.files[0]); file.value = ''; };
    const last = Store.meta('lastBackup');

    const key = input({ type: 'password', value: Store.meta('googleKey', ''), maxLength: 100, autocomplete: 'off' });
    const google = el('form', { onsubmit: async (e) => { e.preventDefault(); await Store.setMeta('googleKey', key.value.trim()); toast(key.value.trim() ? 'Google Books wird ab jetzt mit gefragt.' : 'Google Books ist aus.'); } },
      el('p', { className: 'muted', textContent: 'Optional. Mit einem eigenen kostenlosen Schlüssel fragt die App zusätzlich Google Books und findet öfter Klappentexte. Ohne Schlüssel sucht sie bei der Deutschen Nationalbibliothek und Open Library.' }),
      field('API-Schlüssel', key), el('p', { className: 'muted small', textContent: 'Der Schlüssel bleibt auf diesem Gerät und steht nicht in der Sicherung.' }), el('button', { className: 'button', textContent: 'Schlüssel speichern' }));

    const places = Parts.locations(), groups = Library.duplicates().length;
    const node = el('div', { className: 'settings' },
      Parts.section('Sicherung', el('p', { className: 'muted', textContent: 'Alles liegt nur auf diesem Gerät. Speichere eine Sicherung und lade sie auf einem anderen Gerät, um die Bibliothek dorthin zu bringen. Beim Laden wird zusammengeführt; bei jedem Eintrag gilt die neuere Fassung.' }),
        el('p', { className: 'muted small', textContent: last ? `Letzte Sicherung: ${Format.date(last)}` : 'Noch keine Sicherung gespeichert.' }),
        el('div', { className: 'row' }, button('Sicherung speichern', saveBackup, { icon: 'download', kind: 'primary' }), button('Sicherung laden', () => file.click(), { icon: 'upload' }), file)),
      Parts.section('Excel-Datei', el('p', { className: 'muted', textContent: 'Die ganze Bibliothek als Tabelle, zum Lesen, Sortieren und Drucken, auch mit deinen Notizen. Zurück in die App laden lässt sie sich nicht, dafür ist die Sicherung da.' }),
        button('Als Excel-Datei speichern', () => ExcelExport.save(), { icon: 'download' })),
      Parts.section('Namen', save),
      Parts.section('Standorte', places.map((l) => el('div', { className: 'setting-line' }, icon('pin'), el('span', { textContent: Library.locationName(l) }), el('span', { className: 'muted small', textContent: Format.count(Library.list({ location: l.id }).length, 'Buch', 'Bücher') }),
        iconButton('edit', 'Bearbeiten', async () => { if (await Parts.editLocation(l)) App.refresh(); }), iconButton('trash', 'Löschen', () => removeLocation(l)))),
      button('Neuer Standort', async () => { if (await Parts.editLocation()) App.refresh(); }, { icon: 'plus', kind: 'quiet' })),
      MatchScan.missing() > 0 && Parts.section('ISBN und Cover', el('p', { className: 'muted', textContent: `${Format.count(MatchScan.missing(), 'gedrucktes Buch hat', 'gedruckte Bücher haben')} noch keine ISBN. Beim Nachscannen ordnet die App jedes Buch seinem Eintrag zu.` }), button('Bücher nachscannen', () => App.go('match'), { icon: 'scan' })),
      Parts.section('Mehrfach vorhanden', el('p', { className: 'muted', textContent: groups ? `${Format.count(groups, 'Werk ist', 'Werke sind')} mehr als einmal in der Bibliothek.` : 'Nichts ist doppelt.' }), groups > 0 && button('Ansehen', () => App.go('duplicates'), { icon: 'copy' })),
      Parts.section('Google Books', google));
    return { title: 'Einstellungen', back: 'home', node };
  }

  function viewDuplicates() {
    const groups = Library.duplicates();
    const node = el('div', {}, groups.length ? groups.map((g) => el('section', { className: 'section' }, el('h2', { textContent: g.items[0].title }),
      el('p', { className: 'muted small', textContent: `${g.items.length} Exemplare · ${g.sameEdition ? 'gleiche Ausgabe dabei' : 'verschiedene Ausgaben'}` }), el('div', { className: 'lines' }, g.items.map((i) => Parts.row(i))))) : empty('Nichts ist doppelt.'));
    return { title: 'Mehrfach vorhanden', back: 'settings', node };
  }

  return { view, viewDuplicates };
})();
