// ISBN-10, ISBN-13 und EAN-13: prüfen und umrechnen.
// Global: Isbn. Benutzt kein anderes Modul.
'use strict';
const Isbn = (() => {
  const clean = (text) => String(text || '').toUpperCase().replace(/[^0-9X]/g, '');

  const validEan = (digits) => /^\d{13}$/.test(digits)
    && [...digits].reduce((sum, d, i) => sum + Number(d) * (i % 2 ? 3 : 1), 0) % 10 === 0;
  const valid13 = (code) => /^97[89]/.test(code) && validEan(code);
  const valid10 = (code) => /^\d{9}[\dX]$/.test(code)
    && [...code].reduce((sum, d, i) => sum + (d === 'X' ? 10 : Number(d)) * (10 - i), 0) % 11 === 0;

  function to13(text) {
    const code = clean(text);
    if (valid13(code)) return code;
    if (!valid10(code)) return '';
    const base = `978${code.slice(0, 9)}`;
    const sum = [...base].reduce((s, d, i) => s + Number(d) * (i % 2 ? 3 : 1), 0);
    return base + (10 - sum % 10) % 10;
  }

  // Nummern mit 979 haben keine ISBN-10.
  function to10(text) {
    const code = to13(text);
    if (!code.startsWith('978')) return '';
    const base = code.slice(3, 12);
    const rest = (11 - [...base].reduce((s, d, i) => s + Number(d) * (10 - i), 0) % 11) % 11;
    return base + (rest === 10 ? 'X' : rest);
  }

  // ISBN-13 eines Mediums oder Entwurfs, '' wenn keine gültige eingetragen ist
  const of = (item) => to13(item.isbn13) || to13(item.isbn10);

  return { of, clean, valid: (text) => Boolean(to13(text)), validEan, to13, to10 };
})();
