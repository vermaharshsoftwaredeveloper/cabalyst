/** @type {import('@storybook/react-vite').StorybookConfig} */
const config = {
  stories: ['../doc/storybook/**/*.mdx'],
  addons: ['@storybook/addon-essentials'],
  framework: {
    name: '@storybook/react-vite',
    options: {},
  },
  docs: {
    autodocs: false,
  },
  staticDirs: [],
  async viteFinal(config) {
    return {
      ...config,
      optimizeDeps: {
        ...config.optimizeDeps,
        include: [
          ...(config.optimizeDeps?.include || []),
          '@mdx-js/react',
        ],
      },
    };
  },
};

export default config;
