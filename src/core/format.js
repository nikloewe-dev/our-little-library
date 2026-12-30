// Feste Listen und Darstellung von Zahlen, Zeiten und Daten.
// Global: Format. Benutzt kein anderes Modul.
'use strict';
const Format = (() => {
  const APP_NAME = 'Our Little Library'; // Vorgabe; in den Einstellungen änderbar
  const STATUS = {
    book: { new: 'Ungelesen', now: 'Gerade am Lesen', done: 'Gelesen', stopped: 'Abgebrochen', want: 'Möchte ich lesen' },
    audio: { new: 'Noch nicht gehört', now: 'Gerade am Hören', done: 'Fertig gehört', stopped: 'Abgebrochen', want: 'Möchte ich hören' },
  };
  STATUS.ebook = STATUS.book;
  const MEDIA = { book: 'Gedrucktes Buch', ebook: 'E-Book', audio: 'Hörbuch' };
  const BINDINGS = ['Hardcover', 'Taschenbuch', 'Broschiert', 'Leinen', 'Schuber', 'Sonstige'];
  const CONDITIONS = ['Neu', 'Sehr gut', 'Gut', 'Gebraucht', 'Beschädigt'];
  const PROVIDERS = {
    audio: ['Audible', 'Spotify', 'BookBeat', 'Storytel', 'Apple Books', 'Google Play Books', 'Eigene Audiodateien', 'Sonstige'],
    ebook: ['Kindle', 'Tolino', 'Kobo', 'Apple Books', 'Google Play Books', 'Eigene Dateien', 'Sonstige'],
  };
  const GENRES = ['Roman', 'Krimi', 'Thriller', 'Fantasy', 'Science-Fiction', 'Klassiker', 'Sachbuch', 'Biografie', 'Kochbuch', 'Kinderbuch', 'Jugendbuch', 'Historischer Roman', 'Liebesroman', 'Ratgeber', 'Lyrik'];
  const LANGUAGES = { ger: 'Deutsch', deu: 'Deutsch', de: 'Deutsch', eng: 'Englisch', en: 'Englisch', fre: 'Französisch', fra: 'Französisch', fr: 'Französisch', spa: 'Spanisch', es: 'Spanisch', ita: 'Italienisch', it: 'Italienisch', dut: 'Niederländisch', nld: 'Niederländisch', nl: 'Niederländisch', swe: 'Schwedisch', nor: 'Norwegisch', dan: 'Dänisch', fin: 'Finnisch', pol: 'Polnisch', rus: 'Russisch', jpn: 'Japanisch', por: 'Portugiesisch', tur: 'Türkisch', lat: 'Latein' };

  const number = (n) => Number(n || 0).toLocaleString('de-DE');
  const count = (n, one, many) => `${number(n)} ${n === 1 ? one : many}`;

  function duration(minutes) {
    const total = Math.max(0, Math.round(Number(minutes) || 0));
    const h = Math.floor(total / 60), m = total % 60;
    return h ? `${number(h)} Std.${m ? ` ${m} Min.` : ''}` : `${m} Min.`;
  }

  // "2026-12-30" oder ein Zeitstempel -> "30.12.2026"
  function date(value) {
    if (!value) return '';
    if (typeof value === 'string') return value.split('-').reverse().join('.');
    return new Date(value).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  // Datum in Ortszeit als "2026-12-30"
  function isoDay(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  const today = () => isoDay(new Date());

  // Für Vergleiche: klein, ohne Akzente und Satzzeichen.
  const plain = (text) => String(text ?? '').toLowerCase().replace(/ß/g, 'ss').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  // Nur echte Webadressen dürfen geöffnet werden, zum Beispiel kein "javascript:".
  function webUrl(text) {
    try {
      const url = new URL(String(text).trim());
      return /^https?:$/.test(url.protocol) ? url.href : '';
    } catch { return ''; }
  }

  return { APP_NAME, STATUS, MEDIA, BINDINGS, CONDITIONS, PROVIDERS, GENRES, LANGUAGES, number, count, duration, date, isoDay, today, plain, webUrl };
})();
