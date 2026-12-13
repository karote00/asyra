/** Theme is a browser preference, independent from document and camera history. */
const themeStorageKey = 'building-model.theme'

function displayTheme(dark: boolean) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.documentElement.classList.toggle('dark', dark)
}

export function applyTheme(dark: boolean) {
  displayTheme(dark)
  localStorage.setItem(themeStorageKey, dark ? 'dark' : 'light')
}

export function restoreTheme() {
  displayTheme(localStorage.getItem(themeStorageKey) === 'dark')
}
