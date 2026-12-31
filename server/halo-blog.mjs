
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import { convertToPinyin, removeEmptyString } from '@vuepress-reco/shared';
import xss from 'xss';
import { stringify } from 'yaml';
import { oldPosts, prepareContent, readFrontMatter, slugFor } from '../halo/content.mjs';
import { announcementSlug } from '../halo/announcement.mjs';
import { buildVuePress, discardBuild } from './vuepress.mjs';

const publicApi = '/apis/api.content.halo.run/v1alpha1';
const sourceAnnotation = 'sinan.blog/vuepress-source';
const aboutName = '373a5f79-f44f-441a-9df1-85a4f553ece8';
const pageSize = 50;

export function haloOrigin(value) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password
    || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Halo 地址必须是包含协议和主机的站点地址。');
  }
  return url.origin;
}

function published(item) {
  return item.spec?.publish === true && !item.spec.deleted && item.spec.visible === 'PUBLIC'
    && item.status?.phase === 'PUBLISHED';
}

async function markdownFiles(root, current = root) {
  const files = [];

  for (const entry of await readdir(current, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;

    const path = join(current, entry.name);

    if (entry.isDirectory()) files.push(...await markdownFiles(root, path));
    if (entry.isFile() && entry.name.endsWith('.md')) {
      files.push(relative(root, path).split(sep).join('/'));
    }
  }

  return files;
}

function dayInChina(datetime) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date(datetime));
}

function labels(items) {
  return (items || []).map((item) => item.spec.displayName);
}

function attachmentLinks(body, upstream, publicOrigin) {
  const escaped = upstream.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const link = new RegExp(`(\\]\\(\\s*<?|(?:src|href)=["'])(?:${escaped})?(/upload/)`, 'g');
  return body.replace(link, '$1' + publicOrigin + '$2');
}

function safeHaloHtml(content, upstream, publicOrigin) {
  return xss(attachmentLinks(content, upstream, publicOrigin), {
    stripIgnoreTag: true,
    stripIgnoreTagBody: ['script', 'style', 'iframe'],
  });
}

function coverUrl(cover, upstream, publicOrigin) {
  if (typeof cover !== 'string' || !cover.trim()) return null;

  try {
    const url = new URL(cover, upstream);

    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    if (url.origin === upstream) return publicOrigin + url.pathname + url.search + url.hash;

    return url.href;
  } catch {
    return null;
  }
}

function makePage(post, original, upstream, publicOrigin) {
  const { raw, content } = post.content || {};

  if (typeof content !== 'string') throw new Error('Halo 没有返回已发布正文。');

  const markdown = typeof raw === 'string'
    && !/^(?:\s*<!--.*?-->)*\s*<(?:p|h[1-6]|div|section|ul|ol|table|blockquote|pre)[\s>]/is.test(raw);

  const useOriginal = original && raw === original.initial.content.raw;

  let body;

  if (useOriginal) {
    body = original.body;
  } else if (markdown) {
    body = attachmentLinks(raw, upstream, publicOrigin);
  } else {
    const safeHtml = safeHaloHtml(content, upstream, publicOrigin);
    body = '<div v-pre>\n' + safeHtml + '\n</div>\n';
  }

  const frontmatter = {
    ...(!useOriginal && markdown && { haloPublishedMarkdown: true }),
    ...original?.metadata,
    title: post.spec.title,
  };

  const excerpt = post.status.excerpt?.trim();
  if (excerpt) frontmatter.haloExcerpt = excerpt;

  if (!useOriginal) {
    const updated = Date.parse(post.status.lastModifyTime || post.spec.publishTime);
    if (Number.isFinite(updated)) frontmatter.haloUpdatedTime = updated;
  }

  if (post.spec.publishTime && Number.isFinite(Date.parse(post.spec.publishTime))
      && String(frontmatter.date ?? '').replaceAll('/', '-') !== dayInChina(post.spec.publishTime)) {
    frontmatter.date = post.spec.publishTime;
  }

  for (const field of ['tags', 'categories']) {
    const values = labels(post[field]);
    if (values.length || frontmatter[field]) frontmatter[field] = values;
  }

  const cover = coverUrl(post.spec.cover, upstream, publicOrigin);

  if (cover) {
    frontmatter.haloCover = cover;
    body = `![文章封面](<${cover}>)\n\n${body.trimStart()}`;
  }

  return '---\n' + stringify(frontmatter) + '---\n' + body.replace(/^\r?\n/, '');
}

function recordFor(post, originals) {
  const original = originals.get(post.metadata.annotations?.[sourceAnnotation]);
  const slug = slugFor(String(post.spec.slug || post.metadata.name));
  const source = original ? original.initial.source : 'blogs/halo/' + slug + '.md';
  const url = original
    ? oldPosts[source]?.[1] || '/' + source.replace(/\.md$/, '.html')
    : '/blogs/halo/' + slug + '.html';

  return {
    name: post.metadata.name,
    revision: post.spec.releaseSnapshot,
    fingerprint: JSON.stringify([
      post.metadata.name, post.spec.releaseSnapshot, post.spec.title, post.spec.publishTime,
      source, post.status.permalink, post.spec.cover, post.status.excerpt,
      ...['categories', 'tags'].map((group) => (post[group] || []).map((item) =>
        [item.spec.displayName, item.status?.permalink])),
    ]),
    post,
    original,
    source,
    url,
  };
}

function addRedirect(redirects, alias, target, upstream, publicOrigin = upstream) {
  if (!alias) return;

  const url = new URL(alias, upstream);
  if (url.origin !== upstream && url.origin !== publicOrigin) return;

  const key = decodeURIComponent(url.pathname);
  if (key !== target && key.startsWith('/') && !key.startsWith('//')) {
    redirects.set(key, target);
  }
}

export async function openHaloBlog(root, { upstream, publicOrigin, refreshMs = 15_000 }) {
  let current;
  let previous;
  let timer;
  let running;
  let closed = false;
  let failures = 0;
  let signature;
  let snapshot = new Map();
  let publicRedirects = new Map();

  const originals = new Map();
  const template = await prepareContent();

  for (const initial of template.records) {
    if (initial.type !== 'post') continue;

    const text = await readFile(join(root, initial.source), 'utf8');
    originals.set(initial.source, { initial, ...readFrontMatter(text) });
  }

  async function request(path, { allowMissing = false } = {}) {
    const response = await fetch(upstream + publicApi + path, {
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });

    if (allowMissing && response.status === 404) return null;
    if (!response.ok) throw new Error('Halo ' + path + ' 返回 HTTP ' + response.status);

    return response.json();
  }

  async function publishedPosts() {
    const posts = [];
    let result;
    let page = 1;

    do {
      result = await request('/posts?page=' + page + '&size=' + pageSize);

      if (!Array.isArray(result.items)) throw new Error('Halo 文章列表格式无效。');

      posts.push(...result.items.filter(published));
      page += 1;
    } while (result.hasNext);

    return posts;
  }

  async function sync() {
    const pageQuery = new URLSearchParams({ fieldSelector: 'spec.slug=' + announcementSlug });

    const [posts, about, pages] = await Promise.all([
      publishedPosts(),
      request('/singlepages/' + aboutName, { allowMissing: true }),
      request('/singlepages?' + pageQuery, { allowMissing: true }),
    ]);

    if (pages && !Array.isArray(pages.items)) {
      throw new Error('Halo 独立页面列表格式无效。');
    }

    const announcement = pages?.items.find((page) =>
      page.spec?.slug === announcementSlug && published(page));

    const records = posts
      .map((post) => recordFor(post, originals))
      .sort((a, b) => a.source.localeCompare(b.source));

    if (about && published(about)) {
      records.push({
        ...recordFor(about, originals),
        detail: about,
        source: 'views/other/about.md',
        url: '/views/other/about.html',
      });
    }

    const nextSignature = JSON.stringify([
      records.map(({ fingerprint }) => fingerprint),
      announcement && [announcement.metadata.name, announcement.spec.title, announcement.spec.releaseSnapshot],
    ]);

    if (nextSignature === signature || closed) return;

    if (new Set(records.map(({ source }) => source)).size !== records.length) {
      throw new Error('Halo 有多篇文章映射到同一个 VuePress 文件。');
    }

    let bulletin = null;

    if (announcement) {
      const page = await request('/singlepages/' + encodeURIComponent(announcement.metadata.name));

      if (!published(page) || page.spec.slug !== announcementSlug
        || page.spec.releaseSnapshot !== announcement.spec.releaseSnapshot) {
        throw new Error('Halo 公告正在更新，下次同步将重试。');
      }

      if (typeof page.content?.content !== 'string') {
        throw new Error('Halo 没有返回已发布公告正文。');
      }

      const html = safeHaloHtml(page.content.content, upstream, publicOrigin).trim();

      if (html) {
        bulletin = {
          title: page.spec.title,
          html,
          revision: JSON.stringify([page.metadata.name, page.spec.releaseSnapshot, page.spec.title]),
        };
      }
    }

    const next = new Map();

    for (let index = 0; index < records.length; index += 12) {
      await Promise.all(records.slice(index, index + 12).map(async (record) => {
        const cached = snapshot.get(record.name);

        if (cached?.fingerprint === record.fingerprint) {
          next.set(record.name, cached);
          return;
        }

        const detail = record.detail || await request('/posts/' + encodeURIComponent(record.name));

        if (!published(detail) || detail.spec.releaseSnapshot !== record.revision) {
          throw new Error('Halo 文章正在发布，下次同步将重试。');
        }

        const content = makePage(detail, record.original, upstream, publicOrigin);
        next.set(record.name, { ...record, content });
      }));
    }

    const redirects = new Map([
      ['/categories/other/1.html', '/categories/'],
      ['/tags/1/', '/tags/'],
    ]);

    for (const record of next.values()) {
      addRedirect(redirects, record.post.status.permalink, record.url, upstream, publicOrigin);

      const sourceAlias = '/' + record.source.replace(/\.md$/, '.html');

      addRedirect(redirects, sourceAlias.replace(/\/README\.html$/, '/index.html'), record.url, upstream);
      addRedirect(redirects, sourceAlias.replace(/\.html$/, ''), record.url, upstream);

      if (record.url.endsWith('/')) {
        addRedirect(redirects, record.url.slice(0, -1), record.url, upstream);
      }

      for (const group of ['categories', 'tags']) {
        for (const item of record.post[group] || []) {
          const key = convertToPinyin(removeEmptyString(item.spec.displayName));
          const target = `/${group}/${encodeURIComponent(key)}/1.html`;

          addRedirect(redirects, item.status?.permalink, target, upstream, publicOrigin);
        }
      }
    }

    const candidate = await buildVuePress(root, {
      halo: true,
      async prepare(work) {
        await writeFile(join(work, '.vuepress', 'announcement.json'), JSON.stringify(bulletin));

        const desired = new Set([...next.values()].map(({ source }) => source));
        const paths = (await markdownFiles(join(work, 'blogs')))
          .map((path) => 'blogs/' + path);

        await Promise.all(
          paths.filter((path) => !desired.has(path)).map((path) => rm(join(work, path))),
        );

        for (const { source, content } of next.values()) {
          await mkdir(dirname(join(work, source)), { recursive: true });
          await writeFile(join(work, source), content);
        }
      },
    });

    if (closed) {
      await discardBuild(candidate);
      return;
    }

    const expired = previous;
    previous = current;
    current = candidate;
    publicRedirects = redirects;
    snapshot = next;
    signature = nextSignature;

    await discardBuild(expired);

    console.log(`VuePress 已同步 Halo 的 ${posts.length} 篇已发布文章。`);
  }

  async function refresh() {
    let nextDelay = refreshMs;
    try {
      await sync();
      failures = 0;
    } catch (error) {
      failures += 1;
      nextDelay = Math.max(refreshMs, Math.min(300_000, 30_000 * 2 ** (failures - 1)));
      const state = current ? '继续使用上次构建' : '等待首次构建';
      console.error(`Halo 同步暂未完成，${state}。${nextDelay / 1000} 秒后重试。`, error);
    }
    if (closed) return;

    timer = setTimeout(() => { running = refresh(); }, nextDelay);
    timer.unref();
  }

  running = refresh();

  return {
    get directory() {
      return current?.dist;
    },
    get previousDirectory() {
      return previous?.dist;
    },
    redirect: (path) => publicRedirects.get(path),
    async close() {
      closed = true;
      clearTimeout(timer);
      await running;
      await Promise.all([discardBuild(current), discardBuild(previous)]);
    },
  };
}
