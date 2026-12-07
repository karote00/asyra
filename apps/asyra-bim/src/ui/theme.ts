/** Theme is a browser preference, independent from document and camera history. */
const themeStorageKey = 'building-model.theme'

export function applyTheme(dark: boolean) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.documentElement.classList.toggle('dark', dark)
  localStorage.setItem(themeStorageKey, dark ? 'dark' : 'light')
}

export function restoreTheme() {
  applyTheme(localStorage.getItem(themeStorageKey) === 'dark')
}
