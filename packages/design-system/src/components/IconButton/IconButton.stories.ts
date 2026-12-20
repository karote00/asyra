import type { Meta, StoryObj } from '@storybook/react'
import { expect, fn } from 'storybook/test'
import { IconButton } from './IconButton.js'

const meta = {
  title: 'Example/IconButton',
  component: IconButton,
  parameters: { layout: 'centered' }
} satisfies Meta<typeof IconButton>

export default meta

export const Disclosure: StoryObj<typeof meta> = {
  args: {
    icon: 'ChevronRight',
    iconClassName: 'h-2 w-2 [&>svg]:h-2 [&>svg]:w-2',
    'aria-label': 'Expand Group',
    onClick: fn()
  },

  play: async ({ args, canvas, userEvent }) => {
    const button = canvas.getByRole('button', { name: 'Expand Group' })
    const icon = button.querySelector('svg')

    await expect(button).toHaveAttribute('type', 'button')
    await expect(button).toHaveAttribute('aria-label', 'Expand Group')
    await expect(icon).toBeInTheDocument()
    await expect(icon?.parentElement).toHaveClass('h-2', 'w-2')
    await userEvent.click(button)
    await expect(args.onClick).toHaveBeenCalledTimes(1)
  }
}
