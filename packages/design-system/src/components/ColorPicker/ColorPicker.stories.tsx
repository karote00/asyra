import { expect, fireEvent, fn, within } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import ColorPicker from './ColorPicker.js'

const meta: Meta<typeof ColorPicker> = {
  title: 'Example/ColorPicker',
  component: ColorPicker,
  parameters: {
    layout: 'centered',
    backgrounds: {
      default: 'dark'
    }
  },
  tags: ['autodocs']
}

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  render: () => {
    const [color, setColor] = useState('#0A84FF')
    const [opacity, setOpacity] = useState(0.72)

    return (
      <div className="min-h-[320px] bg-[#1B1C1D] p-10">
        <ColorPicker
          color={color}
          opacity={opacity}
          onChange={(next) => {
            setColor(next.color)
            setOpacity(next.opacity)
          }}
        />
      </div>
    )
  }
}

function alphaVisibility(showAlpha: boolean): Story {
  return {
    args: {
      color: '#ffffff',
      showAlpha,
      formatDefinitions: [],
      'data-testid': 'color',
      onChange: fn()
    },

    play: async ({ canvas, canvasElement }) => {
      const page = within(canvasElement.ownerDocument.body)

      await fireEvent.pointerDown(canvas.getByTestId('color-trigger'))
      await expect(await page.findByTestId('color-hue')).toBeInTheDocument()
      await expect(page.queryByTestId('color-alpha') !== null).toBe(showAlpha)
    }
  }
}

export const WithAlpha: Story = alphaVisibility(true)
export const WithoutAlpha: Story = alphaVisibility(false)
