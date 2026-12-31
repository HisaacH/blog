import { readFile } from 'node:fs/promises';
import { createPage, defineUserConfig, type HeadConfig, type Page } from "vuepress";
import { convertToPinyin, removeEmptyString } from '@vuepress-reco/shared';
import recoTheme from "vuepress-theme-reco";
import { viteBundler, type ViteBundlerOptions } from '@vuepress/bundler-vite'
import { webpackBundler } from '@vuepress/bundler-webpack'
import { applyHaloUpdateTimes, restrictHaloMarkdown } from './halo-markdown'

const fromHalo = process.env.BLOG_BUILD_FROM_HALO === '1';
const taxonomyGroups = [
  { key: 'categories', title: '分类', text: 'Categories' },
  { key: 'tags', title: '标签', text: 'Tags' },
] as const;
const taxonomyMenus = taxonomyGroups.map(({ text }) => ({ text, children: [] as { text: string; link: string }[] }));
const blogAnnouncement: { title?: string; html?: string; revision?: string } = {};

function publicAssetUrl(key: 'BLOG_HERO_URL' | 'BLOG_DEFAULT_COVER_URL' | 'BLOG_FONT_URL' | 'BLOG_BRAND_ASSET_BASE_URL') {
  const value = process.env[key]?.trim();
  if (!value) return undefined;
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error(`${key} 必须是可公开访问的 HTTPS 资源地址。`);
  }
  return url.href;
}

const blogFontUrl = publicAssetUrl('BLOG_FONT_URL');
const brandAssetBase = publicAssetUrl('BLOG_BRAND_ASSET_BASE_URL')?.replace(/\/$/, '');
const head: HeadConfig[] = [];

if (brandAssetBase) {
  head.push(['link', { rel: 'icon', href: `${brandAssetBase}/favicon.ico` }]);
}
if (blogFontUrl) {
  head.push(['style', {}, `@font-face {
    font-family: "Blog MiSans";
    src: url(${JSON.stringify(blogFontUrl)});
    font-weight: 600;
    font-display: swap;
  }`]);
}

function taxonomyLinks(pages: Page[], key: 'categories' | 'tags', title: string) {
  const terms = new Map<string, string>();
  for (const page of pages) {
    if (!page.filePathRelative?.startsWith('blogs/') || !page.title || page.frontmatter.publish === false) continue;
    const values = page.frontmatter[key];
    for (const value of Array.isArray(values) ? values : [values]) {
      if (typeof value !== 'string' || !value.trim()) continue;
      terms.set(convertToPinyin(removeEmptyString(value)), value);
    }
  }
  return [
    { text: `全部${title}`, link: `/${key}/` },
    ...Array.from(terms, ([path, text]) => ({ text, link: `/${key}/${encodeURIComponent(path)}/1.html` }))
      .sort((a, b) => a.text.localeCompare(b.text, 'zh-CN')),
  ];
}

export default defineUserConfig({
  title: "司南指北",
  description: "塔嘛腰里别着个癞蛤蟆",
  head,
  bundler: viteBundler(),
  port: 8080,
  // bundler: webpackBundler(),

  ...(fromHalo && {
    markdown: { importCode: false },
    extendsMarkdown: restrictHaloMarkdown,
  }),
  extendsBundlerOptions(bundlerOptions: ViteBundlerOptions, app) {
    if (app.options.bundler.name !== '@vuepress/bundler-vite') return;
    const viteOptions = bundlerOptions.viteOptions ??= {};
    const plugins = viteOptions.plugins ??= [];
    plugins.push({
      name: 'blog-post-card',
      enforce: 'pre',
      resolveId(source, importer) {
        const component = importer?.split('?')[0];
        if (source === './PostItem.vue' && component?.endsWith('/vuepress-theme-reco/lib/client/components/PostList.vue')) {
          return app.dir.source('.vuepress/PostCard.vue');
        }
        if (source === './DropdownLink.vue' && component?.endsWith('/vuepress-theme-reco/lib/client/components/NavbarLinks.vue')) {
          return app.dir.source('.vuepress/NavDropdown.vue');
        }
        if (source === './BannerBrand.vue' && component?.endsWith('/vuepress-theme-reco/lib/client/components/Home/index.vue')) {
          return app.dir.source('.vuepress/BannerBrand.vue');
        }
      },
    });
  },
  async onInitialized(app) {
    if (fromHalo) {
      applyHaloUpdateTimes(app);
      const announcement = JSON.parse(await readFile(app.dir.source('.vuepress/announcement.json'), 'utf8').catch((error) => {
        if (error.code === 'ENOENT') return 'null';
        throw error;
      }));
      if (announcement) Object.assign(blogAnnouncement, announcement);
    }
    for (const [index, { key, title }] of taxonomyGroups.entries()) {
      taxonomyMenus[index].children = taxonomyLinks(app.pages, key, title);
      app.pages.push(await createPage(app, {
        path: `/${key}/`,
        frontmatter: { title, layout: 'TaxonomyIndex', taxonomy: key },
      }));
    }
  },
  theme: recoTheme({
    // The helper imports VuePress client code that needs its generated route aliases.
    viteBundlerOptions: { viteOptions: { ssr: { noExternal: ["@vuepress/helper"] } } },
    style: "@vuepress-reco/style-default",
    logo: `${brandAssetBase || ''}/ava.png`,
    author: "isaac",
    authorAvatar: `${brandAssetBase || ''}/avatar.jpg`,
    docsRepo: "https://github.com/vuepress-reco/vuepress-theme-reco-next",
    docsBranch: "main",
    docsDir: "example",
    // primaryColor: '#ea4d50',
    lastUpdatedText: "",
    // series 为原 sidebar
    series: {
      "/docs/theme-reco/": [
        {
          text: "module one",
          children: ["home", "theme"],
        },
        {
          text: "module two",
          children: ["api", "plugin"],
        },
      ],
    },
    navbar: [
      { text: "Home", link: "/" },
      ...taxonomyMenus,
      {
        text: "Docs",
        children: [
          { text: "Python", link: "/blogs/Python/Python基础"},
          { text: "vuepress-theme-reco", link: "/blogs/other/guide" },
        ],
      },
    ],
    blogAnnouncement,
    blogHeroImage: publicAssetUrl('BLOG_HERO_URL'),
    blogDefaultCover: publicAssetUrl('BLOG_DEFAULT_COVER_URL') || 'https://oss.isaacyn.cn/blog/bg2.png',
    // commentConfig: {
    //   type: 'valine',
    //   // options 与 1.x 的 valineConfig 配置一致
    //   options: {
    //     // appId: 'xxx',
    //     // appKey: 'xxx',
    //     // placeholder: '填写邮箱可以收到回复提醒哦！',
    //     // verify: true, // 验证码服务
    //     // notify: true,
    //     // recordIP: true,
    //     // hideComments: true // 隐藏评论
    //   },
    // },
  }),
  // debug: true,
});
