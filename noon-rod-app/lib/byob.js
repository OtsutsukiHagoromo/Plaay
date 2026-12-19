// Build Your Own Mix: a box is at least 6 pieces, added by the builder (sections/pl-byob.liquid)
// as one line per piece type, all carrying the same hidden _box id and a "Flavours" list. A piece
// that reaches an order without them (a quick-add tile, Reorder, a catalog checkout link) has no
// flavours to pack and was never checked against the minimum.
export const BYOB_MIN_PIECES = 6;

const isByob = (li) => /^build your (own mix|box)\b/i.test(String(li.title || li.name || ''));
const prop = (li, key) => (li.properties || []).find((p) => p.name === key)?.value;

// Order line items (REST webhook shape) -> problems with its boxes, or [] when they're fine.
export function boxProblems(lineItems, min = BYOB_MIN_PIECES) {
  const boxes = new Map();
  const problems = [];
  for (const li of lineItems || []) {
    if (!isByob(li)) continue;
    const box = prop(li, '_box');
    const flavours = prop(li, 'Flavours');
    if (!box || !flavours) {
      problems.push(`${li.quantity} x ${li.variant_title || li.title} added without box contents (no flavours)`);
      continue;
    }
    boxes.set(box, (boxes.get(box) || 0) + Number(li.quantity || 0));
  }
  for (const [box, pieces] of boxes) if (pieces < min) problems.push(`box ${box} has ${pieces} pieces, fewer than ${min}`);
  return problems;
}
