// "Maeva", "maeva" and "Maeva " are the same label.
export function labelKey(label: string) {
  return label.trim().toLowerCase();
}
