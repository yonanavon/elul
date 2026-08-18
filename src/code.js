'use strict';

const crypto = require('crypto');

// אלפבית ללא תווים שקל להתבלבל ביניהם (0/O, 1/I/L) – הקוד נכתב ביד על דף מודפס.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function randomChars(n) {
  const bytes = crypto.randomBytes(n);
  let out = '';
  for (let i = 0; i < n; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

/** מייצר קוד אישי בפורמט FR5-D4G */
function generateCode({ prefixLength = 3, suffixLength = 3 } = {}) {
  return `${randomChars(prefixLength)}-${randomChars(suffixLength)}`;
}

/**
 * מנרמל קוד שהוקלד: מסיר רווחים ומקפים, ממיר לאותיות גדולות ומוסיף מקף במקום הנכון.
 * מחזיר null אם הקוד אינו בפורמט תקין (למשל אורך שגוי או תו שאינו קיים באלפבית).
 */
function normalizeCode(input, { prefixLength = 3, suffixLength = 3 } = {}) {
  if (typeof input !== 'string') return null;

  const cleaned = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const total = prefixLength + suffixLength;
  if (cleaned.length !== total) return null;

  for (const ch of cleaned) {
    if (!ALPHABET.includes(ch)) return null;
  }
  return `${cleaned.slice(0, prefixLength)}-${cleaned.slice(prefixLength)}`;
}

module.exports = { generateCode, normalizeCode, ALPHABET };
