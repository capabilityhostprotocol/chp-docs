import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared';

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: 'Capability Host Protocol — Docs',
    },
    links: [
      {
        text: 'Main site',
        url: 'https://capabilityhostprotocol.com',
      },
      {
        text: 'GitHub',
        url: 'https://github.com/capabilityhostprotocol/chp-core',
      },
    ],
  };
}
