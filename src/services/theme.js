const storageKey = 'peeko.theme';
const themes = new Set(['system', 'light', 'dark']);

export function createTheme({ root, storage, system, applyWindow, onChange }) {
  let preference = storage.getItem(storageKey);
  if (!themes.has(preference)) preference = 'system';

  function apply() {
    const effective = preference === 'system' ? (system.matches ? 'dark' : 'light') : preference;
    root.dataset.theme = effective;
    applyWindow(preference === 'system' ? null : preference);
  }
  function onSystemChange() {
    if (preference === 'system') apply();
  }
  system.addEventListener('change', onSystemChange);
  apply();

  return {
    get preference() { return preference; },
    set(value) {
      if (!themes.has(value) || value === preference) return;
      preference = value;
      storage.setItem(storageKey, value);
      apply();
      onChange(value);
    },
    dispose() { system.removeEventListener('change', onSystemChange); }
  };
}
