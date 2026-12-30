// Barcode scannen: ein Buch, oder viele hintereinander (Serie) mit anschließender Prüfung.
// Global: Scan. Benutzt: MatchScan, Store, Library, Barcode, Books, Isbn, Add, ItemForm, Parts, Cover, Format, dom.js, App
'use strict';
const Scan = (() => {
  let stream = null, run = 0, tone;

  // Die Serie liegt in der Datenbank, damit sie einen Neustart übersteht.
  // Eintrag: { id, isbn, state: 'search' | 'ok' | 'choose' | 'none' | 'error', item, drafts, message, who, owner }
  // who und owner: wer gescannt hat und wem Neues dann gehört, auch wenn vor dem Speichern gewechselt wird
  const tray = () => Store.meta('tray', []);
  let queue = Promise.resolve();
  const change = (edit) => { queue = queue.catch(() => {}).then(() => Store.setMeta('tray', edit(tray()))); return queue; };
  const scannedBy = () => ({ who: Library.person(), owner: Store.meta('owner', Library.person()) });
  const update = (id, changes) => change((list) => list.map((t) => (t.id === id ? { ...t, ...changes } : t)));

  function stop() {
    run++;
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
  }

  function beep() {
    try {
      tone ||= new AudioContext();
      const sound = tone.createOscillator(), volume = tone.createGain();
      volume.gain.value = 0.08;
      sound.frequency.value = 880;
      sound.connect(volume).connect(tone.destination);
      sound.start();
      sound.stop(tone.currentTime + 0.12);
    } catch { /* ohne Ton */ }
    navigator.vibrate?.(60);
  }

  function cameraMessage(error) {
    if (error?.name === 'NotAllowedError') return 'Die App darf die Kamera nicht benutzen. Tippe neben der Adresse auf das Symbol für die Website-Einstellungen, erlaube die Kamera und versuche es erneut.';
    if (error?.name === 'NotFoundError') return 'Auf diesem Gerät wurde keine Kamera gefunden. Gib die ISBN ein oder wähle ein Foto des Barcodes.';
    if (error?.name === 'NotReadableError') return 'Die Kamera wird gerade von einer anderen App benutzt. Schließe sie und versuche es erneut.';
    return 'Die Kamera konnte nicht gestartet werden. Gib die ISBN ein oder wähle ein Foto des Barcodes.';
  }

  // Sucht die Angaben zu einem Eintrag der Serie.
  async function resolve(entry, onchange) {
    let result;
    try {
      const { drafts } = await Books.byIsbn(entry.isbn, Add.options());
      if (drafts.length === 1) {
        const cover = await Books.findCover(drafts[0]);
        result = { state: 'ok', item: ItemForm.toItem({ ...drafts[0], owner: entry.owner }, { cover }), message: '' };
      } else if (drafts.length) result = { state: 'choose', drafts, message: 'Mehrere Ausgaben gefunden' };
      else result = { state: 'none', message: 'Nichts gefunden' };
    } catch (error) { result = { state: 'error', message: error.message }; }
    await update(entry.id, result);
    onchange?.();
  }

  // lookup(isbn, target): eigene Suche statt "neues Medium hinzufügen"; dann immer nur ein Buch
  // each(isbn): viele nacheinander, die der Aufrufer selbst verarbeitet; ergibt die Meldung dazu. below: sein Bereich unter der Kamera
  function view(media = 'book', { lookup, each, below } = {}) {
    let series = !lookup && !each && Store.meta('series', false), busy = false, last = '', lastAt = 0;
    const video = el('video', { muted: true, playsInline: true, 'aria-label': 'Kamerabild' });
    const status = el('p', { className: 'scan-status', role: 'status' });
    const target = el('div', { className: 'results', 'aria-live': 'polite' });
    const retry = button('Kamera starten', () => start(), { icon: 'camera', kind: 'primary' });
    const torch = iconButton('flash', 'Licht an oder aus', async () => {
      const track = stream?.getVideoTracks()[0];
      const on = !track?.getSettings().torch;
      await track?.applyConstraints({ advanced: [{ torch: on }] }).catch(() => toast('Das Licht lässt sich hier nicht einschalten.'));
    }, 'torch');
    torch.hidden = true;
    const camera = el('div', { className: 'camera' }, video, el('div', { className: 'frame' }, el('i')), torch);
    const trayBox = el('div', { className: 'tray-hint' });

    function drawTray() {
      const list = tray();
      trayBox.replaceChildren(...(list.length ? [button(`${Format.count(list.length, 'gescanntes Medium', 'gescannte Medien')} prüfen`, () => App.go('tray'), { icon: 'check', kind: 'primary wide' })] : []));
    }

    async function found(code) {
      if (!Isbn.valid(code)) { status.textContent = 'Das ist kein Buch-Barcode. Die Nummer beginnt bei Büchern mit 978 oder 979.'; return; }
      if (series || each) {
        // Derselbe Barcode bleibt meist noch einen Moment im Bild.
        if (code === last && Date.now() - lastAt < 4000) { lastAt = Date.now(); return; }
        last = code; lastAt = Date.now();
        beep();
        if (each) { status.textContent = each(code); return; }
        const again = tray().some((t) => t.isbn === code);
        const entry = { id: Store.newId(), isbn: code, state: 'search', media, ...scannedBy() };
        await change((list) => [...list, entry]);
        status.textContent = again ? `${code} ist jetzt zweimal in der Liste.` : `${code} erfasst. Nächstes Buch bitte.`;
        drawTray();
        resolve(entry);
        return;
      }
      if (busy) return;
      busy = true;
      beep();
      stop();
      camera.hidden = true;
      retry.hidden = false;
      status.textContent = '';
      await (lookup ? lookup(code, target) : Add.lookup(code, media, target));
      busy = false;
    }

    async function watch(mine) {
      while (mine === run && video.isConnected) {
        // Hinter einem offenen Fenster wird nicht weitergescannt.
        if (video.readyState >= 2 && !document.hidden && !document.querySelector('dialog[open]')) {
          const code = await Barcode.read(video).catch(() => '');
          if (mine !== run) return;
          if (code && !document.querySelector('dialog[open]')) await found(code);
        }
        await new Promise((next) => setTimeout(next, 120));
      }
      if (mine === run) stop();
    }

    async function start() {
      stop();
      const mine = run;
      target.replaceChildren();
      retry.hidden = true;
      if (!navigator.mediaDevices?.getUserMedia) {
        camera.hidden = true;
        status.textContent = 'Die Kamera funktioniert nur über eine sichere Adresse (https). Gib die ISBN ein oder wähle ein Foto des Barcodes.';
        return;
      }
      status.textContent = 'Kamera wird gestartet …';
      try {
        const opened = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } });
        if (mine !== run || !video.isConnected) return opened.getTracks().forEach((t) => t.stop());
        stream = opened;
        camera.hidden = false;
        video.srcObject = opened;
        await video.play();
        const track = opened.getVideoTracks()[0], can = track.getCapabilities?.() || {};
        torch.hidden = !can.torch;
        if (can.focusMode?.includes('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
        status.textContent = 'Halte den Barcode auf der Rückseite in den Rahmen.';
        watch(mine);
      } catch (error) {
        if (mine !== run) return;
        stop();
        camera.hidden = true;
        retry.hidden = false;
        status.textContent = cameraMessage(error);
      }
    }

    const photo = el('input', { type: 'file', accept: 'image/*', hidden: true });
    photo.onchange = async () => {
      const file = photo.files[0];
      photo.value = '';
      if (!file) return;
      status.textContent = 'Lese den Barcode im Foto …';
      let code = '';
      try { const picture = await createImageBitmap(file); code = await Barcode.read(picture, { photo: true }); picture.close(); } catch { /* kein lesbares Bild */ }
      if (code) { last = ''; await found(code); } else status.textContent = 'In diesem Foto wurde kein Barcode erkannt. Fotografiere ihn gerade und nah, oder gib die Nummer ein.';
    };
    const isbn = input({ placeholder: 'ISBN eingeben', maxLength: 20, 'aria-label': 'ISBN' });
    const form = el('form', { className: 'row' }, isbn, el('button', { className: 'button', textContent: 'Los' }));
    form.onsubmit = (e) => {
      e.preventDefault();
      if (!Isbn.valid(isbn.value)) return toast('Das ist keine gültige ISBN.');
      const code = Isbn.to13(isbn.value);
      isbn.value = '';
      last = '';
      found(code);
    };

    const node = el('div', { className: 'scan' },
      !lookup && !each && choice('Art des Scannens', { one: 'Ein Buch', many: 'Mehrere nacheinander' }, series ? 'many' : 'one', (v) => { series = v === 'many'; Store.setMeta('series', series); }),
      camera, status, el('div', { className: 'row center' }, retry), below || (!lookup && trayBox), target, form,
      el('div', { className: 'row center' }, photo, button('Foto eines Barcodes', () => photo.click(), { icon: 'camera', kind: 'quiet' })),
      !lookup && !each && media === 'book' && MatchScan.missing() > 0 && Parts.section('Schon in der Bibliothek?', el('p', { className: 'muted', textContent: `${Format.count(MatchScan.missing(), 'Buch hat', 'Bücher haben')} noch keine ISBN. Scanne sie nacheinander, dann ergänzt die App ISBN und Cover.` }),
        button('Vorhandene Bücher nachscannen', () => App.go('match'), { icon: 'scan' })));
    drawTray();
    return { title: 'Scannen', back: 'home', node, ready: start, leave: stop };
  }

  // Vom Nachscannen: ein Buch, das noch nicht in der Bibliothek steht, zum Prüfen vormerken
  const addToTray = async (isbn, drafts) => {
    const entry = { id: Store.newId(), isbn, ...scannedBy(), media: drafts[0]?.media || 'book', ...(drafts.length === 1 ? { state: 'ok', item: ItemForm.toItem(drafts[0], { cover: await Books.findCover(drafts[0]) }) } : drafts.length ? { state: 'choose', drafts, message: 'Mehrere Ausgaben gefunden' } : { state: 'none', message: 'Nichts gefunden' }) };
    return change((all) => [...all, entry]);
  };

  // ---- Gescannte Medien prüfen und gesammelt speichern
  function viewTray() {
    const node = el('div');
    const searching = new Set();
    const draw = () => { if (node.isConnected || !node.children.length) node.replaceChildren(...content()); };
    const search = (entry) => { searching.add(entry.id); return resolve(entry, () => { searching.delete(entry.id); draw(); }); };

    function editItem(entry) {
      const close = sheet('Prüfen und bearbeiten', ItemForm.build(entry.item || { media: entry.media, isbn13: entry.isbn, owner: entry.owner }, { isNew: true, who: entry.who, saveText: 'Übernehmen',
        onsave: async (item, status, who) => { await update(entry.id, { state: 'ok', item, status, who, message: '' }); close(); draw(); } }));
    }

    function chooseItem(entry) {
      const close = sheet('Welche Ausgabe ist es?', el('div', { className: 'lines' }, entry.drafts.map((d) => el('button', { type: 'button', className: 'line', onclick: async () => {
        close();
        await update(entry.id, { state: 'ok', item: ItemForm.toItem({ ...d, owner: entry.owner }, { cover: await Books.findCover(d) }), message: '' });
        draw();
      } }, el('span', { className: 'row-text' }, el('strong', { textContent: d.title }), el('span', { className: 'muted', textContent: [d.author, d.publisher, d.year].filter(Boolean).join(' · ') }))))));
    }

    function line(entry) {
      const item = entry.item;
      const related = item && Library.related(item);
      const twice = tray().filter((t) => t.isbn === entry.isbn).length > 1;
      const note = related?.same.length ? 'Schon in der Bibliothek: wird ein weiteres Exemplar' : twice ? 'Mehrmals in dieser Liste' : related?.edition.length ? 'Andere Ausgabe schon vorhanden' : related?.format.length ? 'Als andere Medienart schon vorhanden' : '';
      const owner = item && select(Library.owners(), item.owner);
      if (owner) { owner.setAttribute('aria-label', 'Besitzer'); owner.onchange = () => update(entry.id, { item: { ...item, owner: owner.value } }).then(draw); }
      const shelf = item && select(Object.fromEntries(Parts.shelves().map((s) => [s.id, s.name])), item.shelves[0] || '', 'Kein Regal');
      if (shelf) { shelf.setAttribute('aria-label', 'Regal'); shelf.onchange = () => update(entry.id, { item: { ...item, shelves: shelf.value ? [shelf.value] : [] } }).then(draw); }
      return el('div', { className: 'tray-line' }, Cover.node(item || { title: entry.isbn }),
        el('div', { className: 'row-text' }, el('strong', { textContent: item?.title || `ISBN ${entry.isbn}` }), el('span', { className: 'muted', textContent: item?.author || (entry.state === 'search' ? 'Suche …' : entry.message) }),
          note && el('span', { className: 'badge warn', textContent: note }),
          item && el('div', { className: 'row' }, owner, shelf),
          el('div', { className: 'row' }, entry.state === 'choose' && button('Ausgabe wählen', () => chooseItem(entry), { kind: 'primary' }),
            ['none', 'error'].includes(entry.state) && button('Erneut suchen', () => { update(entry.id, { state: 'search' }).then(() => { search(entry); draw(); }); }, { icon: 'refresh' }),
            entry.state !== 'search' && button(item ? 'Bearbeiten' : 'Selbst eintragen', () => editItem(entry), { icon: 'edit', kind: 'quiet' }))),
        iconButton('trash', 'Aus der Liste entfernen', () => change((list) => list.filter((t) => t.id !== entry.id)).then(draw)));
    }

    function content() {
      const list = tray(), ready = list.filter((t) => t.item);
      if (!list.length) return [empty('Hier ist nichts mehr zu prüfen.', button('Weiter scannen', () => App.go('scan'), { icon: 'scan', kind: 'primary' }), button('Zur Bibliothek', () => App.go('library')))];
      const setAll = (changes) => change((all) => all.map((t) => (t.item ? { ...t, item: { ...t.item, ...changes(t.item) } } : t))).then(draw);
      const owner = select(Library.owners(), '', 'Besitzer für alle');
      owner.onchange = () => owner.value && setAll(() => ({ owner: owner.value }));
      const shelf = select({ ...Object.fromEntries(Parts.shelves().map((s) => [s.id, s.name])), '+': 'Neues Regal …' }, '', 'Regal für alle');
      shelf.onchange = async () => { const id = shelf.value === '+' ? await Parts.newShelf() : shelf.value; if (id) await setAll(() => ({ shelves: [id] })); else draw(); };
      const place = select({ ...Object.fromEntries(Parts.locations().map((l) => [l.id, Library.locationName(l)])), '+': 'Neuer Standort …' }, '', 'Standort für alle');
      place.onchange = async () => { const id = place.value === '+' ? await Parts.editLocation() : place.value; if (id) await setAll((i) => (i.media === 'book' ? { location: id } : {})); else draw(); };
      for (const [box, text] of [[owner, 'Besitzer für alle'], [shelf, 'Regal für alle'], [place, 'Standort für alle']]) box.setAttribute('aria-label', text);
      const save = button(`${Format.count(ready.length, 'Medium', 'Medien')} speichern`, async () => {
        save.disabled = true;
        try {
          for (const t of ready) { await ItemForm.store({ ...t.item, createdAt: Date.now() }, t.status || 'new', t.who); await change((all) => all.filter((x) => x.id !== t.id)); }
          toast(`${Format.count(ready.length, 'Medium steht', 'Medien stehen')} jetzt in der Bibliothek.`);
          if (tray().length) draw(); else App.go('library');
        } catch (error) { toast(`Nicht gespeichert: ${error.message}`); draw(); }
      }, { icon: 'check', kind: 'primary wide' });
      save.disabled = !ready.length;
      return [el('div', { className: 'bulk' }, owner, shelf, place), el('div', { className: 'tray' }, list.map(line)),
        list.length > ready.length && el('p', { className: 'muted', textContent: 'Einträge ohne Angaben bleiben in der Liste, bis du sie ergänzt oder entfernst.' }),
        el('div', { className: 'row center' }, button('Weiter scannen', () => App.go('scan'), { icon: 'scan' })), el('div', { className: 'save-bar' }, save)].filter(Boolean);
    }
    node.replaceChildren(...content());
    return { title: 'Gescannte Bücher', back: 'scan', node, ready: () => {
      // Unterbrochene Suchen (zum Beispiel nach einem Neustart) wieder aufnehmen und laufende anzeigen.
      const timer = setInterval(() => {
        if (!node.isConnected) return clearInterval(timer);
        if (node.contains(document.activeElement) && /SELECT|INPUT/.test(document.activeElement.tagName)) return;
        const now = JSON.stringify(tray().map((t) => t.state));
        if (now !== node.dataset.state) { node.dataset.state = now; draw(); }
      }, 700);
      for (const t of tray()) if (t.state === 'search' && !searching.has(t.id) && Date.now() - parseInt(t.id.slice(0, 8), 36) > 40000) search(t);
    } };
  }

  return { view, viewTray, addToTray, trayCount: () => tray().length, stop };
})();
