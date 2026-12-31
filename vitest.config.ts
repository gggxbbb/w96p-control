import { defineConfig } from 'vitest/config'
import { playwright } from '@vitest/browser-playwright'

export default defineConfig({
  resolve: { dedupe: ['react', 'react-dom'] },
  optimizeDeps: {
    include: [
      'react', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-dom', 'react-dom/client',
      'lucide-react', 'zustand', 'zustand/middleware', 'idb', 'zod', 'react-grid-layout', 'workbox-window',
    ],
  },
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    browser: {
      enabled: true,
      headless: true,
      provider: playwright({ launchOptions: { channel: 'chrome' } }),
      instances: [{ browser: 'chromium' }],
      screenshotFailures: false,
      commands: {
        async adjustSlider({ page, context, iframe }, source: 'mouse' | 'touch' | 'cancel' | 'keyboard') {
          const slider = iframe.getByRole('slider', { name: '调节风速' })
          const box = await slider.boundingBox()
          if (!box) throw new Error('找不到风速滑块')
          const x = box.x + box.width / 2
          const y = box.y + box.height / 2
          if (source === 'keyboard') {
            await slider.focus()
            await page.keyboard.down('ArrowRight')
            await page.keyboard.down('ArrowRight')
            await page.keyboard.up('ArrowRight')
          } else if (source === 'mouse') {
            await page.mouse.move(x, y)
            await page.mouse.down()
            await page.mouse.move(x + 36, y, { steps: 4 })
            await page.mouse.up()
          } else {
            const cdp = await context.newCDPSession(page)
            try {
              await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
              for (const dx of [12, 24, 36]) {
                await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx, y }] })
              }
              await cdp.send('Input.dispatchTouchEvent', { type: source === 'cancel' ? 'touchCancel' : 'touchEnd', touchPoints: [] })
            } finally {
              await cdp.detach()
            }
          }
        },
      },
    },
  },
})
