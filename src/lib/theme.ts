const KEY = 'forja-theme'

export type Theme = 'dark' | 'light'

export function getTheme(): Theme {
  try {
    return (localStorage.getItem(KEY) as Theme) || 'dark'
  } catch {
    return 'dark'
  }
}

export function setTheme(t: Theme) {
  try {
    localStorage.setItem(KEY, t)
  } catch {
    /* ignore */
  }
  document.documentElement.classList.toggle('dark', t === 'dark')
}

export function initTheme() {
  setTheme(getTheme())
}
