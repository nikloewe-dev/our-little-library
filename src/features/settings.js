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

  // Fragt, ob Gelöschtes aus der Datei zurückkommen soll; Schließen heißt: gelöscht lassen
  const askDeleted = (count) => new Promise((resolve) => {
    let answer = false;
    const close = sheet('Gelöschte Medien zurückholen?', [
      el('p', { textContent: `${Format.count(count, 'Medium', 'Medien')} aus dieser Datei ${count === 1 ? 'hast du auf diesem Gerät gelöscht. Beim Zurückholen kommt es' : 'hast du auf diesem Gerät gelöscht. Beim Zurückholen kommen sie'} so wieder, wie ${count === 1 ? 'es' : 'sie'} in der Datei ${count === 1 ? 'steht' : 'stehen'}, mit Status, Notizen, Ausleihen, Regalen und Standort.` }),
      el('div', { className: 'row end' }, button('Gelöscht lassen', () => close()), button('Zurückholen', () => { answer = true; close(); }, { kind: 'primary' }))], { onclose: () => resolve(answer) });
  });

  // Was beim Laden passiert ist; Zeilen ohne Medien fallen weg
  function showResult(r) {
    const lines = [['Neu dazugekommen', r.added], ['Aktualisiert', r.updated], ['Zurückgeholt', r.revived], ['Gelöscht, weil in der Datei gelöscht', r.removed],
      ['Unverändert, hier schon aktuell', r.same], ['Nicht geladen, weil hier gelöscht', r.deleted], ['Nicht lesbar', r.unreadable]].filter(([, n]) => n);
    const close = sheet('Sicherung geladen', [
      lines.length ? el('dl', { className: 'result' }, lines.map(([name, n]) => [el('dt', { textContent: name }), el('dd', { textContent: Format.number(n) })])) : el('p', { textContent: 'In dieser Datei stehen keine Medien.' }),
      el('div', { className: 'row end' }, button('Fertig', () => close(), { kind: 'primary' }))]);
  }

  async function loadBackup(file) {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const r = await Store.restore(data);
      App.refresh();
      if (r.deleted && await askDeleted(r.deleted)) {
        // Der zweite Durchgang findet nur noch die gelöschten, alles andere ist schon übernommen.
        const again = await Store.restore(data, { revive: true });
        r.revived += again.revived;
        r.deleted = again.deleted;
        App.refresh();
      }
      setTimeout(App.fillGaps, 5000);
      showResult(r);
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
    const me = input({ value: names.me, maxLength: 30, placeholder: 'Ka' }), mother = input({ value: names.mother, maxLength: 30, placeholder: 'Ani' }), app = input({ value: appName, maxLength: 40 });
    const save = el('form', { onsubmit: async (e) => {
      e.preventDefault();
      await Store.save({ settings: [{ id: 'names', me: me.value.trim(), mother: mother.value.trim(), app: app.value.trim() }] });
      App.refresh();
      toast('Gespeichert.');
    } }, field('Erste Person', me), field('Zweite Person', mother), field('Name der App', app), el('button', { className: 'button primary', textContent: 'Speichern' }));

    const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
    file.onchange = () => { loadBackup(file.files[0]); file.value = ''; };
    const last = Store.meta('lastBackup');

    const key = input({ type: 'password', value: Store.meta('googleKey', ''), maxLength: 100, autocomplete: 'off' });
    const google = el('form', { onsubmit: async (e) => { e.preventDefault(); await Store.setMeta('googleKey', key.value.trim()); toast(key.value.trim() ? 'Google Books wird ab jetzt mit gefragt.' : 'Google Books ist aus.'); } },
      el('p', { className: 'muted', textContent: 'Optional. Mit einem eigenen kostenlosen Schlüssel fragt die App zusätzlich Google Books und findet öfter Klappentexte. Ohne Schlüssel sucht sie bei der Deutschen Nationalbibliothek und Open Library.' }),
      field('API-Schlüssel', key), el('p', { className: 'muted small', textContent: 'Der Schlüssel bleibt auf diesem Gerät und steht nicht in der Sicherung.' }), el('button', { className: 'button', textContent: 'Schlüssel speichern' }));

    const wrong = Library.misplaced().length, moved = Library.moved().length, { me: first, mother: second } = Library.people();
    const move = async (run, count, name) => {
      try { await run(); } catch (error) { return toast(`Nicht gespeichert: ${error.message}`); }
      App.refresh();
      toast(`${Format.count(count, 'Eintrag zählt', 'Einträge zählen')} jetzt zu ${name}.`);
    };
    const places = Parts.locations(), groups = Library.duplicates().length;
    const change = async (who) => {
      try { await Library.usePerson(who); } catch (error) { toast(`Nicht gespeichert: ${error.message}`); }
      App.refresh();
    };
    const node = el('div', { className: 'settings' },
      Parts.section('Ansicht', choice('Ansicht', Library.people(), Library.person(), change),
        el('p', { className: 'muted', textContent: 'Status, Bewertung, Notizen und Zitate führt die App für jede Person getrennt. Startseite, Filter und Vorschläge richten sich nach der Ansicht. Die Wahl bleibt auf diesem Gerät gespeichert.' })),
      Parts.section('Sicherung', el('p', { className: 'muted', textContent: 'Alles liegt nur auf diesem Gerät. Speichere eine Sicherung und lade sie auf einem anderen Gerät, um die Bibliothek dorthin zu bringen. Beim Laden wird zusammengeführt; bei jedem Eintrag gilt die neuere Fassung. Medien, die du erst nach dem Speichern der Datei gelöscht hast, kommen nur auf Nachfrage zurück.' }),
        el('p', { className: 'muted small', textContent: last ? `Letzte Sicherung: ${Format.date(last)}` : 'Noch keine Sicherung gespeichert.' }),
        el('div', { className: 'row' }, button('Sicherung speichern', saveBackup, { icon: 'download', kind: 'primary' }), button('Sicherung laden', () => file.click(), { icon: 'upload' }), file)),
      (wrong > 0 || moved > 0) && Parts.section('Einträge aus den Bücherlisten',
        wrong > 0 && el('p', { className: 'muted', textContent: `${Format.count(wrong, 'Notiz gehört', 'Notizen gehören')} zu Büchern von ${second}, ${wrong === 1 ? 'zählt' : 'zählen'} aber zu ${first}. Verschoben wird nur, was seit dem Import niemand geändert hat.` }),
        wrong > 0 && button(`Zu ${second} verschieben`, () => move(Library.movePersonal, wrong, second)),
        moved > 0 && el('p', { className: 'muted', textContent: `${Format.count(moved, 'Eintrag wurde', 'Einträge wurden')} zu ${second} verschoben.` }),
        moved > 0 && button(`Zurück zu ${first}`, () => move(Library.movePersonalBack, moved, first), { kind: 'quiet' })),
      Parts.section('Excel-Datei', el('p', { className: 'muted', textContent: `Die ganze Bibliothek als Tabelle, zum Lesen, Sortieren und Drucken, mit Status, Bewertung und Notizen von ${Library.nameOf()}. Zurück in die App laden lässt sie sich nicht, dafür ist die Sicherung da.` }),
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
