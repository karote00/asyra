import { workspaceThemeTarget } from '../workspace/dom'
import React, { useState, useEffect } from 'react'
import { Button } from '@asyra/design-system'

const ThemeToggle: React.FC = () => {
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    if (workspaceThemeTarget() !== document.documentElement) {
      return true
    }

    const theme = localStorage.getItem('theme')

    if (!theme) {
      return true
    }

    return theme === 'dark'
  })

  useEffect(() => {
    const target = workspaceThemeTarget()

    target.classList.toggle('dark', isDarkMode)
    if (target !== document.documentElement) {
      return
    }

    if (isDarkMode) {
      localStorage.setItem('theme', 'dark')
    } else {
      localStorage.setItem('theme', 'light')
    }
  }, [isDarkMode])

  const toggleTheme = () => {
    setIsDarkMode((prev) => !prev)
  }

  return (
    <div data-toolbar-action="toggleTheme" style={{ display: 'none' }}>
      <Button
        onClick={toggleTheme}
        label={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
      />
    </div>
  )
}

export default ThemeToggle
