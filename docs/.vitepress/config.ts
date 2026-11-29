// docs/.vitepress/config.ts
import { defineConfig } from 'vitepress'
import baseConfig from '@frontfactory/vitepress-theme/config'

export default defineConfig({
  extends: baseConfig,
  title: 'Maera',
  description: 'Declarative IoT Dashboard Framework',
  vite: {
    css: { postcss: {} }
  },
  themeConfig: {
    nav: [
      { text: 'Home', link: '/' },
      { text: 'Syntax Reference', link: '/syntax' }
    ],
    sidebar: [
      {
        text: 'Dokumentasi',
        items: [
          { text: 'Syntax Reference', link: '/syntax' }
        ]
      }
    ],
    socialLinks: [
      { icon: 'github', link: 'https://github.com/peymodengoprek/maera' }
    ]
  }
})