// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import tailwindcss from '@tailwindcss/vite';

// https://astro.build/config
export default defineConfig({
  site: 'https://mcp-tool-shop-org.github.io',
  base: '/mcp-arcade-cabinets',
  trailingSlash: 'always',
  integrations: [
    starlight({
      title: 'MCP Arcade Cabinets',
      description:
        'Three deterministic arcade cabinets on one wire-driven chassis: Ghost on the Menu, Vibe Typer, and COMPACT!.',
      disable404Route: true,
      favicon: '/favicon.svg',
      head: [
        {
          tag: 'meta',
          attrs: {
            property: 'og:image',
            content: 'https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/og-card.svg',
          },
        },
        {
          tag: 'meta',
          attrs: {
            name: 'twitter:card',
            content: 'summary_large_image',
          },
        },
        {
          tag: 'meta',
          attrs: {
            name: 'twitter:image',
            content: 'https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/og-card.svg',
          },
        },
      ],
      social: [
        { icon: 'github', label: 'GitHub', href: 'https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets' },
      ],
      sidebar: [
        {
          label: 'Handbook',
          items: [{ autogenerate: { directory: 'handbook' } }],
        },
      ],
      customCss: ['./src/styles/starlight-custom.css'],
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
