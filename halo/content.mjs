import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { basename, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import MarkdownIt from 'markdown-it';
import { parse } from 'yaml';

const root = fileURLToPath(new URL('../', import.meta.url));
const markdown = new MarkdownIt({ html: false });
export const oldPosts = {
  'blogs/FastApi/README.md': ['fastapi-series', '/blogs/FastApi/'],
  'blogs/FastApi/fastApi基础.md': ['fastapi-basics', '/blogs/FastApi/fastApijichu.html'],
  'blogs/Python/README.md': ['python-series', '/blogs/Python/'],
  'blogs/Python/Python基础.md': ['python-basics', '/blogs/Python/Pythonjichu.html'],
  'blogs/Python/Python深入.md': ['python-in-depth', '/blogs/Python/Pythonshenru.html'],
  'blogs/Python/Python进阶.md': ['python-advanced', '/blogs/Python/Pythonjinjie.html'],
  'blogs/Vue/README.md': ['vue-series', '/blogs/Vue/'],
  'blogs/Vue/Vue基础.md': ['vue-basics', '/blogs/Vue/Vuejichu.html'],
  'blogs/Vue/Vue进阶.md': ['vue-advanced', '/blogs/Vue/Vuejinjie.html'],
  'blogs/other/guide.md': ['vuepress-theme-reco', '/blogs/other/guide.html'],
};

export function readFrontMatter(text) {
  const frontMatter = text.match(/^\uFEFF?---[ \t]*\r?\n((?:[^\n]*\n)*?)---[ \t]*(?:\r?\n|$)/);
  if (!frontMatter) return { metadata: {}, body: text };
  return { metadata: parse(frontMatter[1]) || {}, body: text.slice(frontMatter[0].length) };
}

export function slugFor(value) {
  const ascii = value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const digest = createHash('sha256').update(value).digest('hex').slice(0, 10);
  return /^[a-z0-9-]+$/i.test(value) && ascii.length <= 40 && ascii ? ascii : 'item-' + digest;
}

function dateOf(value, source) {
  if (value == null) return undefined;
  const normalized = String(value).replaceAll('/', '-');
  const datetime = /^\d{4}-\d\d-\d\d$/.test(normalized)
    ? new Date(normalized + 'T12:00:00+08:00')
    : new Date(value);
  if (Number.isNaN(datetime.valueOf())) throw new Error(source + ' 的发布日期无效。');
  return datetime.toISOString();
}

function terms(value) {
  return [...new Set((Array.isArray(value) ? value : [value])
    .filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim()))];
}

export function rendered(body) {
  return { raw: body, rawType: 'markdown', content: markdown.render(body) };
}

async function collect(dir) {
  const paths = [];
  for (const entry of await readdir(join(root, dir), { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) paths.push(...await collect(path));
    if (entry.isFile() && entry.name.endsWith('.md')) paths.push(path);
  }
  return paths.sort();
}

async function readSource(source) {
  return readFrontMatter(await readFile(join(root, source), 'utf8'));
}

export async function prepareContent() {
  const home = await readSource('README.md');
  const records = [];
  for (const file of await collect('blogs')) {
    const source = relative(root, join(root, file)).split(sep).join('/');
    const { metadata, body } = await readSource(source);
    const filename = basename(source, '.md');
    const [legacySlug, oldUrl] = oldPosts[source] || [];
    const slug = slugFor(String(metadata.slug || legacySlug || source.slice(6, -3)));
    // The legacy Reco guide is the only article that uses a VuePress custom container.
    const bodyForHalo = source === 'blogs/other/guide.md'
      ? body.replace(/^::: tip (.+)\r?\n([\s\S]*?)^:::\s*$/m, (_, title, text) =>
        ['> **' + title + '**', '>', ...text.trimEnd().split(/\r?\n/).map((line) =>
          '> ' + line.replace(/<br\s*\/?\s*>/gi, ''))].join('\n'))
      : body;
    records.push({
      type: 'post',
      source,
      oldUrl,
      title: String(metadata.title || filename),
      slug,
      publishTime: dateOf(metadata.date, source),
      categories: terms(metadata.categories ?? metadata.category),
      tags: terms(metadata.tags ?? metadata.tag),
      draft: metadata.draft === true,
      content: rendered(bodyForHalo),
    });
  }
  const description = String(home.metadata.bannerBrand?.tagline || '');
  records.push({
    type: 'page', source: 'README.md', oldUrl: '/views/other/about',
    title: '关于', slug: 'about', categories: [], tags: [], draft: false,
    content: rendered([description, home.body.trim()].filter(Boolean).join('\n\n') + '\n'),
  });
  if (new Set(records.map(({ slug }) => slug)).size !== records.length) {
    throw new Error('源文件生成了重复文章别名。');
  }
  return { records, description };
}
