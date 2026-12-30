// Ausleihe gedruckter Bücher: Übersicht, Abschnitt auf der Detailseite, Formular.
// Global: Loans. Benutzt: Store, Library, Parts, Cover, Format, dom.js, App
'use strict';
const Loans = (() => {
  let owner = ''; // gewählter Besitzer in der Übersicht

  const dates = (loan) => [`seit ${Format.date(loan.since)}`, loan.due && `zurück bis ${Format.date(loan.due)}`].filter(Boolean).join(', ');
  const past = (loan) => `${Format.date(loan.since)} bis ${Format.date(loan.returned)}`;

  function edit(item, loan = {}) {
    const isNew = !loan.id;
    const to = input({ value: loan.to || '', required: true, maxLength: 80, list: 'known-borrowers' });
    const day = (value) => input({ type: 'date', value: value || '' });
    const since = day(loan.since || Format.today()), due = day(loan.due), returned = day(loan.returned);
    const notes = el('textarea', { rows: 3, value: loan.notes || '', maxLength: 2000 });
    const save = async (row, message) => {
      try { await Store.save({ loans: [row] }); } catch (error) { return toast(`Nicht gespeichert: ${error.message}`); }
      close(); toast(message); App.refresh();
    };
    const form = el('form', { noValidate: true, onsubmit: (e) => {
      e.preventDefault();
      if (!to.value.trim()) { to.focus(); return toast('Trage ein, wer das Buch bekommt.'); }
      if (!since.value) { since.focus(); return toast('Trage das Ausleihdatum ein.'); }
      if (due.value && due.value < since.value) { due.focus(); return toast('Die geplante Rückgabe liegt vor dem Ausleihdatum.'); }
      if (returned.value && returned.value < since.value) { returned.focus(); return toast('Die Rückgabe liegt vor dem Ausleihdatum.'); }
      save({ ...loan, id: loan.id || Store.newId(), itemId: item.id, to: to.value.trim(), since: since.value, due: due.value, returned: returned.value, notes: notes.value.trim() }, 'Gespeichert.');
    } },
    el('p', { className: 'muted', textContent: `${item.title} · ${Library.owners()[item.owner]}` }),
    field('Ausgeliehen an *', to), el('datalist', { id: 'known-borrowers' }, Library.borrowers().map((value) => el('option', { value }))),
    el('div', { className: 'form-grid' }, field('Ausgeliehen am *', since), field('Geplante Rückgabe', due), !isNew && field('Zurückgegeben am', returned)),
    field('Notizen', notes),
    el('div', { className: 'row end' }, !isNew && button('Löschen', async () => {
      if (!await ask('Ausleihe löschen?', 'Der Eintrag verschwindet auch aus der Ausleihhistorie.', 'Löschen', 'danger')) return;
      await Store.remove('loans', [loan.id]);
      close(); App.refresh();
    }, { kind: 'danger' }), el('button', { className: 'button primary', textContent: isNew ? 'Ausleihen' : 'Speichern' })));
    const close = sheet(isNew ? 'Buch ausleihen' : 'Ausleihe bearbeiten', form);
  }

  async function giveBack(loan) {
    // Ein Ausleihdatum in der Zukunft darf nicht nach der Rückgabe liegen.
    const today = Format.today();
    await Store.save({ loans: [{ ...loan, returned: today < loan.since ? loan.since : today }] });
    App.refresh();
    toast('Als zurückgegeben eingetragen.', { text: 'Rückgängig', run: async () => { await Store.save({ loans: [{ ...Store.get('loans', loan.id), returned: '' }] }); App.refresh(); } });
  }

  const lateBadge = (loan) => Library.isLate(loan) && el('span', { className: 'badge warn', textContent: 'Überfällig' });
  const actions = (item, loan) => el('div', { className: 'row' }, button('Zurückgegeben', () => giveBack(loan), { icon: 'check' }), button('Bearbeiten', () => edit(item, loan), { icon: 'edit', kind: 'quiet' }));

  // Abschnitt auf der Detailseite
  function section(item) {
    const open = Library.openLoans(item), history = Library.loans().filter((l) => l.itemId === item.id && l.returned);
    return Parts.section('Ausleihe',
      open.map((l) => [el('p', {}, `Ausgeliehen an ${l.to}, ${dates(l)} `, lateBadge(l)), l.notes && el('p', { className: 'muted', textContent: l.notes }), actions(item, l)]),
      !open.length && button('Ausleihen', () => edit(item), { icon: 'lend', kind: 'quiet' }),
      history.length > 0 && el('details', {}, el('summary', { textContent: `Bisherige Ausleihen (${history.length})` }), el('div', { className: 'lines' }, history.map((l) => el('button', { type: 'button', className: 'line', onclick: () => edit(item, l) },
        el('span', { className: 'row-text' }, el('strong', { textContent: l.to }), el('span', { className: 'muted small', textContent: past(l) }), l.notes && el('span', { className: 'muted small', textContent: l.notes })))))));
  }

  function pickBook() {
    const list = el('div', { className: 'lines' }), box = input({ type: 'search', placeholder: 'Titel oder Autor', 'aria-label': 'Suche' });
    const draw = () => {
      const found = Library.list({ lent: 'in', text: box.value }, 'az').slice(0, 30);
      list.replaceChildren(...(found.length ? found.map((i) => Parts.row(i, { picked: false, onpick: () => { close(); edit(i); } })) : [el('p', { className: 'muted', textContent: 'Kein verfügbares gedrucktes Buch gefunden.' })]));
    };
    box.oninput = draw;
    const close = sheet('Welches Buch?', [box, list]);
    draw();
  }

  function view() {
    const body = el('div');
    const line = (loan) => {
      const item = Store.get('items', loan.itemId);
      return el('div', { className: 'loan' }, el('a', { href: `#item/${item.id}` }, Cover.node(item)),
        el('div', { className: 'stack' }, el('a', { href: `#item/${item.id}` }, el('strong', { textContent: item.title })), el('span', {}, `An ${loan.to} `, !loan.returned && lateBadge(loan)),
          el('span', { className: 'muted small', textContent: loan.returned ? past(loan) : dates(loan) }), loan.notes && el('span', { className: 'muted small', textContent: loan.notes }), el('div', {}, Parts.ownerTag(item)),
          loan.returned ? el('div', { className: 'row' }, button('Bearbeiten', () => edit(item, loan), { icon: 'edit', kind: 'quiet' })) : actions(item, loan)));
    };
    const draw = () => {
      const all = Library.loans().filter((l) => !owner || Store.get('items', l.itemId).owner === owner);
      const open = all.filter((l) => !l.returned), late = open.filter(Library.isLate), rest = open.filter((l) => !Library.isLate(l)), history = all.filter((l) => l.returned);
      const lines = (list) => el('div', { className: 'loans' }, list.map(line));
      body.replaceChildren(...[
        late.length > 0 && Parts.section(`Überfällig (${late.length})`, lines(late)),
        Parts.section(`Ausgeliehen (${rest.length})`, rest.length ? lines(rest) : el('p', { className: 'muted', textContent: late.length ? 'Sonst ist nichts ausgeliehen.' : 'Gerade ist nichts ausgeliehen.' })),
        history.length > 0 && Parts.section(`Zurückgegeben (${history.length})`, lines(history))].filter(Boolean));
    };
    const pick = select(Library.owners(), owner, 'Alle');
    pick.onchange = () => { owner = pick.value; draw(); };
    draw();
    return { title: 'Ausleihe', back: 'home', node: el('div', {}, el('div', { className: 'stack' }, button('Buch ausleihen', pickBook, { icon: 'plus', kind: 'primary wide' }), field('Besitzer', pick)), body) };
  }

  return { view, section };
})();
