/** Theme is a browser preference, independent from document and camera history. */
const themeStorageKey = 'building-model.theme'

export function displayTheme(dark: boolean, target = document.documentElement) {
  target.dataset.theme = dark ? 'dark' : 'light'
  target.classList.toggle('dark', dark)
}

export function applyTheme(dark: boolean) {
  displayTheme(dark)
  localStorage.setItem(themeStorageKey, dark ? 'dark' : 'light')
}

export function restoreTheme() {
  displayTheme(localStorage.getItem(themeStorageKey) === 'dark')
}
