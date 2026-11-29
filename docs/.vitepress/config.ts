import { defineConfig } from 'vitepress'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  title: 'Maera',
  description: 'Declarative framework for building dashboard',
  srcExclude: ['design.md'],

  themeConfig: {
    search: {
      provider: 'local',
    },

    nav: [
      { text: 'Home', link: '/' },
      { text: 'Getting Started', link: '/syntax' },
    ],

    sidebar: {
      '/syntax': [
        {
          text: 'Reference',
          items: [
            { text: 'Syntax Reference', link: '/syntax' },
          ],
        },
      ],
    },

    socialLinks: [
      { icon: 'github', link: 'https://github.com/peymodengoprek/maera' },
    ],
  },

  vite: {
    plugins: [tailwindcss()],
    css: {
      postcss: {},
    },
  },
})
