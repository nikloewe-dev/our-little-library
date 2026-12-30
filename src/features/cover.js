// Cover anzeigen, auswählen und auf dem Gerät behalten.
// Global: Cover. Benutzt: Store, Books, Format, dom.js
// item.cover ist eine Webadresse oder der Schlüssel eines eigenen Bildes.
'use strict';
const Cover = (() => {
  const isWeb = (key) => /^https:/.test(key || '');

  function placeholder(item) {
    const tone = [...`${item.title}${item.author}`].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 8, 7);
    return el('span', { className: `cover-blank tone${tone}`, 'data-initial': String(item.title || '?').trim().charAt(0).toUpperCase() },
      el('b', { textContent: item.title || 'Ohne Titel' }), el('small', { textContent: item.author || '' }));
  }

  function node(item, ...extra) {
    const box = el('span', { className: `cover ${item.media === 'audio' ? 'audio' : ''}` }, placeholder(item));
    const show = (src) => {
      const img = el('img', { alt: '', decoding: 'async' });
      img.onload = () => { if (img.naturalWidth > 20) box.querySelector('.cover-blank')?.replaceWith(img); };
      img.src = src;
    };
    if (item.cover) {
      if (Store.hasCover(item.cover)) Store.cover(item.cover).then((data) => (data ? show(data) : null)).catch(() => {});
      else if (isWeb(item.cover)) show(item.cover);
    }
    box.append(...extra.filter(Boolean));
    return box;
  }

  // Verkleinert ein Bild, damit Datenbank und Sicherung klein bleiben.
  async function shrink(blob) {
    const picture = await createImageBitmap(blob);
    const scale = Math.min(1, 640 / Math.max(picture.width, picture.height));
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(picture.width * scale), height: Math.round(picture.height * scale) });
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(picture, 0, 0, canvas.width, canvas.height);
    picture.close();
    return canvas.toDataURL('image/jpeg', 0.85);
  }

  async function upload(file) {
    const key = `own-${Store.newId()}`;
    await Store.putCover(key, await shrink(file));
    return key;
  }

  // Speichert ein Cover aus dem Internet für unterwegs. Erlaubt eine Quelle das nicht,
  // wird das Cover jedes Mal geladen.
  async function keep(key) {
    if (!isWeb(key) || Store.hasCover(key)) return;
    try {
      const response = await fetch(key, { credentials: 'omit' });
      if (response.ok) await Store.putCover(key, await shrink(await response.blob()));
    } catch { /* bleibt als Adresse gespeichert */ }
  }

  // Fenster zum Aussuchen; ruft done(key) auf
  function choose(draft, done) {
    const found = el('div', { className: 'cover-options' });
    const note = el('p', { className: 'muted', textContent: 'Suche Cover zu dieser Ausgabe …' });
    const file = el('input', { type: 'file', accept: 'image/*', hidden: true });
    const pick = (key) => { close(); done(key); };
    file.onchange = async () => {
      if (!file.files[0]) return;
      try { pick(await upload(file.files[0])); } catch { toast('Dieses Bild kann nicht gelesen werden.'); }
    };
    const close = sheet('Cover', [note, found, file, el('div', { className: 'stack' },
      button('Eigenes Bild wählen oder fotografieren', () => file.click(), { icon: 'camera', kind: 'primary' }),
      draft.cover && button('Cover entfernen', () => pick(''), { icon: 'trash' }))]);
    Promise.all(Books.coverUrls(draft).map(async (url) => {
      if (!await Books.loads(url)) return false;
      found.append(el('button', { type: 'button', 'aria-label': 'Dieses Cover verwenden', onclick: () => pick(url) }, el('img', { src: url, alt: '' })));
      return true;
    })).then((ok) => { note.textContent = ok.some(Boolean) ? 'Zu dieser Ausgabe gefunden:' : 'Zu dieser Ausgabe wurde kein Cover gefunden.'; });
  }

  return { node, upload, keep, choose };
})();
