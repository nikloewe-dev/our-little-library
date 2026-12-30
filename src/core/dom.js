// Bausteine für die Oberfläche. Text wird immer als Text gesetzt, nie als HTML.
// Globals: $, el, icon, toast, sheet, ask, field, select, input, choice, chips, stars, bar, empty
'use strict';
const $ = (id) => document.getElementById(id);

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null) continue;
    if (key.includes('-') || key === 'role' || key === 'list') node.setAttribute(key, value);
    else node[key] = value;
  }
  node.append(...children.flat(Infinity).filter((c) => c != null && c !== false));
  return node;
}

const ICONS = {
  home: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z',
  books: 'M5 4h4v16H5zM9 6h4v14H9zM13.5 6.5l3.8-1 3.7 13.6-3.8 1z',
  ebook: 'M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM8 7h8M8 10.5h8M8 14h5M11 18h2',
  lend: 'M4 12h12M12 7l5 5-5 5M20 4v16',
  headphones: 'M4 15v-2a8 8 0 0 1 16 0v2M4 15a2 2 0 0 1 2-1h1v6H6a2 2 0 0 1-2-2zM20 15a2 2 0 0 0-2-1h-1v6h1a2 2 0 0 0 2-2z',
  shelf: 'M4 4v16M20 4v16M4 11h16M4 19h16M7 11V6h3v5M10 11V7h2v4M8 19v-5h2v5M13 19v-5h3v5',
  scan: 'M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 8v8M11 8v8M13.5 8v8M16 8v8',
  plus: 'M12 5v14M5 12h14', search: 'M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14zM16 16l4 4',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM9 15a2 2 0 1 1 0 4 2 2 0 0 1 0-4z',
  back: 'M14 6l-6 6 6 6', next: 'M10 6l6 6-6 6', edit: 'M5 19l1-4L16 5l3 3L9 18zM14 7l3 3', trash: 'M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13M10 11v5M14 11v5',
  check: 'M5 12l5 5 9-10', close: 'M6 6l12 12M18 6L6 18', filter: 'M4 6h16M7 12h10M10 18h4',
  grid: 'M5 4h5v7H5zM14 4h5v7h-5zM5 14h5v6H5zM14 14h5v6h-5z', list: 'M4 6h3v3H4zM10 7h10M4 15h3v3H4zM10 16h10',
  dice: 'M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01',
  link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  pin: 'M12 21c4-5 6-8 6-11a6 6 0 0 0-12 0c0 3 2 6 6 11zM12 8a2 2 0 1 1 0 4 2 2 0 0 1 0-4z',
  camera: 'M4 8h4l1.500-2.500h5L16 8h4v11H4zM12 10.500a3 3 0 1 1 0 6 3 3 0 0 1 0-6z', open: 'M13 5h6v6M19 5l-9 9M10 6H5v13h13v-5',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14', upload: 'M12 16V5M7 9l5-5 5 5M5 20h14', copy: 'M8 8h11v12H8zM5 16V4h11', quote: 'M5 17c3-1 4-3 4-7H5v5h4M14 17c3-1 4-3 4-7h-4v5h4',
  flash: 'M13 3L6 13h5l-1 8 8-11h-5z', refresh: 'M19 12a7 7 0 1 1-2-5l2 2M19 4v5h-5', star: 'M12 4l2.500 5.200 5.700.800-4.100 4 1 5.700-5.100-2.700-5.100 2.700 1-5.700-4.100-4 5.700-.800z',
};
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `icon icon-${name}`);
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

// button('Speichern', run, { icon: 'check', kind: 'primary' })
function button(text, onclick, { icon: name, kind = '', label } = {}) {
  return el('button', { type: 'button', className: `button ${kind}`, onclick, 'aria-label': label }, name && icon(name), text && el('span', { textContent: text }));
}
const iconButton = (name, label, onclick, kind = '') => el('button', { type: 'button', className: `icon-button ${kind}`, title: label, 'aria-label': label, onclick }, icon(name));

let toastTimer;
function toast(message, action) {
  const box = $('toast');
  const hide = () => { box.hidden = true; };
  box.replaceChildren(el('span', { textContent: message }));
  if (action) box.append(el('button', { type: 'button', textContent: action.text, onclick: () => { hide(); action.run(); } }));
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hide, action ? 8000 : 4000);
}

// Ein Fenster, das auf dem Handy von unten kommt. Gibt eine Funktion zum Schließen zurück.
function sheet(title, content, { onclose } = {}) {
  const box = el('dialog', { className: 'sheet', 'aria-label': title });
  const close = () => box.close();
  box.append(el('header', {}, el('h2', { textContent: title }), iconButton('close', 'Schließen', close)), el('div', { className: 'sheet-body' }, content));
  box.onclick = (e) => { if (e.target === box) close(); };
  box.onclose = () => { box.remove(); onclose?.(); };
  document.body.append(box);
  box.showModal();
  return close;
}

// Legt eine Datei bei den Downloads ab
function saveFile(blob, name) {
  const url = URL.createObjectURL(blob);
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// Rückfrage; ergibt true oder false
function ask(title, text, yes, kind = 'primary') {
  return new Promise((resolve) => {
    let answer = false;
    const close = sheet(title, [el('p', { textContent: text }), el('div', { className: 'row end' },
      button('Abbrechen', () => close()), button(yes, () => { answer = true; close(); }, { kind }))], { onclose: () => resolve(answer) });
  });
}

// Eine kurze Eingabe; ergibt den Text oder null
function askText(title, label, value = '', yes = 'Speichern') {
  return new Promise((resolve) => {
    let answer = null;
    const box = input({ value, required: true, maxLength: 80 });
    const form = el('form', { onsubmit: (e) => { e.preventDefault(); if (box.value.trim()) { answer = box.value.trim(); close(); } } },
      field(label, box), el('div', { className: 'row end' }, el('button', { className: 'button primary', textContent: yes })));
    const close = sheet(title, form, { onclose: () => resolve(answer) });
    box.focus();
  });
}

const input = (props = {}) => el('input', { type: 'text', autocomplete: 'off', ...props });

function field(label, control, className = '') {
  return el('label', { className: `field ${className}` }, el('span', { textContent: label }), control);
}

// options: { wert: 'Text' } oder ['Text', ...]; empty: Text für "nichts gewählt"
function select(options, value = '', empty) {
  const pairs = Array.isArray(options) ? options.map((o) => [o, o]) : Object.entries(options);
  if (value && !pairs.some(([v]) => v === value)) pairs.push([value, value]);
  const node = el('select', {}, empty != null && el('option', { value: '', textContent: empty }), pairs.map(([v, t]) => el('option', { value: v, textContent: t })));
  node.value = value ?? '';
  return node;
}

// Wenige Möglichkeiten nebeneinander, genau eine ist gewählt
function choice(label, options, value, onchange) {
  const node = el('div', { className: 'segments', role: 'radiogroup', 'aria-label': label });
  const name = `c${Math.random().toString(36).slice(2)}`;
  for (const [v, text] of Object.entries(options)) {
    node.append(el('label', {}, el('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => { node.value = v; onchange?.(v); } }), el('span', { textContent: text })));
  }
  node.value = value;
  return node;
}

// Zum An- und Abwählen; .value ist die Liste der gewählten Schlüssel
function chips(options, chosen = [], onchange) {
  const node = el('div', { className: 'chips' });
  node.value = [...chosen];
  for (const [v, text] of options) {
    const chip = el('button', { type: 'button', className: 'chip', textContent: text, 'aria-pressed': String(node.value.includes(v)) });
    chip.onclick = () => {
      node.value = node.value.includes(v) ? node.value.filter((x) => x !== v) : [...node.value, v];
      chip.setAttribute('aria-pressed', String(node.value.includes(v)));
      onchange?.(node.value);
    };
    node.append(chip);
  }
  return node;
}

// Noch einmal auf denselben Stern tippen entfernt die Bewertung.
function stars(value, onchange) {
  const node = el('div', { className: 'stars', role: 'group', 'aria-label': 'Bewertung' });
  const draw = () => node.replaceChildren(...[1, 2, 3, 4, 5].map((n) => {
    const star = iconButton('star', `${n} von 5 Sternen`, () => { value = value === n ? 0 : n; draw(); onchange(value); }, n <= value ? 'on' : '');
    star.setAttribute('aria-pressed', String(n === value));
    return star;
  }));
  draw();
  return node;
}

function bar(percent) {
  const fill = el('i');
  fill.style.width = `${percent}%`;
  return el('div', { className: 'bar', role: 'progressbar', 'aria-valuenow': percent, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': 'Fortschritt' }, fill);
}

const empty = (text, ...actions) => el('div', { className: 'empty' }, icon('books'), el('p', { textContent: text }), el('div', { className: 'row center' }, actions));
