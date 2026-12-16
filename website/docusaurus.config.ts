// SPDX-License-Identifier: Apache-2.0
import {existsSync, readFileSync} from 'node:fs';
import {themes as prismThemes} from 'prism-react-renderer';
import type {Config} from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';

// Where the site is served: GitHub Pages by default. Set SITE_URL and BASE_URL to build it for another host.
const url = process.env.SITE_URL ?? 'https://drmaroc.github.io';
const baseUrl = process.env.BASE_URL ?? '/hashtoll/';

const repository = 'https://github.com/drmaroc/hashtoll';

// Docs versions, one per released minor, cut by scripts/version-docs.mjs when a release is published. Once there is
// one, the site shows the latest by default and master as "Next".
const versionsFile = new URL('versions.json', import.meta.url);
const versions: string[] = existsSync(versionsFile) ? JSON.parse(readFileSync(versionsFile, 'utf8')) : [];

const config: Config = {
  title: 'hashtoll',
  tagline: 'A self-hosted proof of work that refuses automated form submissions.',
  favicon: 'favicon.svg',

  url,
  baseUrl,
  trailingSlash: false,
  organizationName: 'drmaroc',
  projectName: 'hashtoll',

  future: {
    v4: true,
    faster: true,
  },

  // A broken link or anchor fails the build, so CI catches it.
  onBrokenLinks: 'throw',
  onBrokenAnchors: 'throw',
  markdown: {
    // .md files are plain Markdown, as on GitHub; .mdx files are MDX.
    format: 'detect',
    mermaid: true,
    hooks: {
      onBrokenMarkdownLinks: 'throw',
    },
  },
  themes: [
    '@docusaurus/theme-mermaid',
    // Search built into the site at build time and run in the browser: no outside service.
    [
      '@easyops-cn/docusaurus-search-local',
      {
        hashed: true,
        language: ['en'],
        indexBlog: false,
        indexPages: true,
        docsRouteBasePath: '/docs',
        highlightSearchTermsOnTargetPage: true,
      },
    ],
  ],

  // The logo and favicon are the repository's, in /assets.
  staticDirectories: ['static', '../assets'],

  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
  },

  presets: [
    [
      'classic',
      {
        docs: {
          sidebarPath: './sidebars.ts',
          editUrl: `${repository}/edit/master/website/`,
        },
        blog: false,
        theme: {
          customCss: './src/css/custom.css',
        },
      } satisfies Preset.Options,
    ],
  ],

  themeConfig: {
    colorMode: {
      respectPrefersColorScheme: true,
    },
    navbar: {
      title: 'hashtoll',
      logo: {
        alt: '',
        src: 'logo.svg',
      },
      items: [
        {type: 'docSidebar', sidebarId: 'docs', position: 'left', label: 'Docs'},
        {to: '/docs/protocol', label: 'Protocol', position: 'left'},
        ...(versions.length > 0 ? [{type: 'docsVersionDropdown' as const, position: 'right' as const}] : []),
        {href: `${repository}/releases`, label: 'Releases', position: 'right'},
        {href: repository, label: 'GitHub', position: 'right'},
      ],
    },
    footer: {
      style: 'dark',
      links: [
        {
          title: 'Docs',
          items: [
            {label: 'Getting started', to: '/docs/getting-started'},
            {label: 'Spring Boot', to: '/docs/spring-boot'},
            {label: 'React', to: '/docs/react'},
            {label: 'Protocol', to: '/docs/protocol'},
          ],
        },
        {
          title: 'Project',
          items: [
            {label: 'GitHub', href: repository},
            {label: 'Releases', href: `${repository}/releases`},
            {label: 'Security', to: '/docs/security'},
            {label: 'Contributing', href: `${repository}/blob/master/CONTRIBUTING.md`},
          ],
        },
      ],
      copyright: `Apache License 2.0. The challenge format is ALTCHA's, used under the MIT License.`,
    },
    prism: {
      theme: prismThemes.github,
      darkTheme: prismThemes.dracula,
      additionalLanguages: ['java', 'properties', 'bash', 'json', 'yaml', 'ini'],
    },
  } satisfies Preset.ThemeConfig,
};

export default config;
