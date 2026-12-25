// Writes HTML safely and updates the page without losing the field being typed in.
class Safe { constructor(text) { this.text = text; } }
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const put = (v) => {
  if (v instanceof Safe) return v.text;
  if (Array.isArray(v)) return v.map(put).join('');
  return v === null || v === undefined || v === false || v === true ? '' : String(v).replace(/[&<>"']/g, (c) => ESC[c]);
};
/** Template tag: every value is escaped, unless it was made by `html` itself. */
export const html = (parts, ...values) => new Safe(parts.reduce((t, p, i) => t + put(values[i - 1]) + p));

function sync(from, to) {
  for (const { name } of [...from.attributes]) if (!to.hasAttribute(name)) from.removeAttribute(name);
  for (const { name, value } of [...to.attributes]) if (from.getAttribute(name) !== value) from.setAttribute(name, value);
  children(from, to);
  if (from.localName === 'input') {
    if (from.type === 'checkbox') from.checked = to.hasAttribute('checked');
    else if (from.type !== 'file' && from.value !== to.value) from.value = to.value;
  } else if (from.localName === 'select') {
    const i = [...to.options].findIndex((o) => o.hasAttribute('selected'));
    if (i >= 0) from.selectedIndex = i;
  }
}
function children(from, to) {
  const want = [...to.childNodes];
  want.forEach((node, i) => {
    const old = from.childNodes[i];
    if (!old) from.append(node);
    else if (old.nodeType !== node.nodeType || old.nodeName !== node.nodeName || (old.id ?? '') !== (node.id ?? '')) old.replaceWith(node);
    else if (node.nodeType === 1) sync(old, node);
    else if (old.data !== node.data) old.data = node.data;
  });
  while (from.childNodes.length > want.length) from.lastChild.remove();
}
/** Makes the inside of an element look like `safe`, changing only what differs. */
export function show(element, safe) {
  const t = document.createElement('template');
  t.innerHTML = put(safe);
  children(element, t.content);
}
