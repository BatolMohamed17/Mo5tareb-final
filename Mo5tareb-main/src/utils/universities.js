// Dropdown choices for universities, with Capital University listed first.
// Only the order on screen changes: the value is still the position in the list, which is what the server stores.
const FIRST = 5; // Capital University

export function universityOptions(labels) {
  const all = labels.map((label, i) => ({ value: String(i), label }));
  return [...all.filter((o) => o.value === String(FIRST)), ...all.filter((o) => o.value !== String(FIRST))];
}
