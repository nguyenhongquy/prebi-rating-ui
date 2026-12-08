import { defineConfig } from 'vitepress'

export default defineConfig({
  lang: 'de-DE',
  title: 'PReBi-Handbuch',
  description: 'Lokaler Dokumentations-Prototyp für den synthetischen Dozierenden-Workflow.',
  themeConfig: {
    nav: [
      { text: 'Start', link: '/' },
      { text: 'Dozierenden-Demo', link: '/lecturer-demo' },
    ],
    sidebar: [
      {
        text: 'Benutzerhandbuch',
        items: [
          { text: 'Start', link: '/' },
          { text: 'Synthetischen Dozierenden-Workflow durchlaufen', link: '/lecturer-demo' },
        ],
      },
    ],
    search: {
      provider: 'local',
    },
  },
})
