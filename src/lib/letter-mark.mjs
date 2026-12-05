// The Qāf Sheikh listener heard one letter said as another (ك where ق belongs): that letter, with its harakat, is shown
// in red inside the word on the page, so the reader sees exactly which letter to put right.
//   markLetter(el, at)   el: the word's element; at: the letter's place among the word's plain letters (as the tracker
//                        counts them, from 0). Only a word written as plain text is marked (a word drawn with tajweed
//                        colours is left as it is, and the whole word shows the mistake instead). Returns true if marked.
import { normalize } from './recite.mjs';

const esc = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function markLetter(el, at) {
  if (!el || at == null || at < 0) return false;
  const old = el.querySelector?.('.bad-l');
  if (old) old.replaceWith(document.createTextNode(old.textContent));
  el.normalize?.();
  if (el.childNodes.length !== 1 || el.firstChild.nodeType !== 3) return false;
  const chars = [...el.textContent];
  let k = -1, start = -1, end = chars.length;
  for (let i = 0; i < chars.length; i++) {
    const n = normalize(chars[i]).trim();
    if (!n) continue;                      // a haraka, sukun, madd sign: belongs to the letter before it
    k += [...n].length;
    if (start < 0 && k >= at) start = i;
    else if (start >= 0) { end = i; break; }
  }
  if (start < 0) return false;
  el.innerHTML = `${esc(chars.slice(0, start).join(''))}<span class="bad-l">${esc(chars.slice(start, end).join(''))}</span>${esc(chars.slice(end).join(''))}`;
  return true;
}

// The letter as the reader sees it, for a message: "ك in place of ق"
export function letterOf(plain, at) { return [...(plain ?? '')][at] ?? ''; }
