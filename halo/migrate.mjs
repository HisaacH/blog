import { readFile } from 'node:fs/promises';
import { prepareContent, rendered, slugFor } from './content.mjs';
import { announcementSlug } from './announcement.mjs';
import { configureKodo, kodoPluginName, kodoSettings, makeKodoPluginUpload } from './kodo.mjs';
import { localSession } from './local-session.mjs';

const siteTitle = '司南指北';
const theme = 'theme-hao';
const core = '/apis/content.halo.run/v1alpha1';
const consoleApi = '/apis/api.console.halo.run/v1alpha1';
const configMaps = '/api/v1alpha1/configmaps';
const website = '/api/v1alpha1';
const sourceKey = 'sinan.blog/vuepress-source';
const pendingKey = 'sinan.blog/pending-import';
const seedAbout = '373a5f79-f44f-441a-9df1-85a4f553ece8';
const seedAboutSnapshot = 'c3f73cc2-194e-4cd8-9092-7386aa50a0e5';
const seedPost = '5152aea5-c2e8-4717-8bba-2263d46e19d5';
const seedPostSnapshot = 'fb5cd6bd-998d-4ccc-984d-5cc23b0a09f9';
const args = new Set(process.argv.slice(2));

function model(apiVersion, kind, name, spec, annotations) {
  return { apiVersion, kind, metadata: { name, annotations }, spec };
}

async function multipart(filename, type, path) {
  const form = new FormData();
  form.set('file', new Blob([await readFile(path)], { type }), filename);
  return form;
}

async function ensurePlugin(api, name, upload) {
  const pluginPath = '/apis/plugin.halo.run/v1alpha1/plugins/' + name;
  let plugin = await api('GET', pluginPath, null, true);
  if (!plugin) {
    const form = typeof upload === 'string'
      ? await multipart(upload, 'application/java-archive', new URL('./.local/' + upload, import.meta.url))
      : await upload();
    plugin = await api('POST', consoleApi + '/plugins/install', form);
  }
  if (!plugin.spec.enabled || plugin.status?.phase !== 'STARTED') {
    await api('PUT', consoleApi + '/plugins/' + name + '/plugin-state', { enable: true, async: false });
  }
}

async function configure(api, description) {
  await ensurePlugin(api, 'willow-mde', 'willow-mde-1.2.0.jar');

  const active = await api('GET', consoleApi + '/themes/-/activation', null, true);
  if (active?.metadata.name !== theme) {
    const installed = await api('GET', '/apis/theme.halo.run/v1alpha1/themes/' + theme, null, true);
    if (!installed) {
      const zip = 'theme-hao-1.7.4.zip';
      await api('POST', consoleApi + '/themes/install',
        await multipart(zip, 'application/zip', new URL('./.local/' + zip, import.meta.url)));
    }
    await api('PUT', consoleApi + '/themes/' + theme + '/activation');
  }

  const setting = await api('GET', configMaps + '/' + theme + '-configMap');
  const system = await api('GET', configMaps + '/system');
  const basic = JSON.parse(system.data.basic || '{}');
  const assetEndpoint = '/apis/console.api.storage.halo.run/v1alpha1/attachments/-/upload';
  const storageVersion = '/apis/storage.halo.run/v1alpha1';
  async function articleAsset(filename, type, source) {
    const existing = (await api('GET', storageVersion + '/attachments?page=1&size=100')).items
      .find((item) => item.spec.displayName === filename);
    const attachment = existing ?? await api('POST', assetEndpoint, await multipart(filename, type,
      new URL('../.vuepress/public/' + source, import.meta.url)));
    const link = attachment.status?.permalink;
    if (!link) throw new Error('没有取得附件链接 ' + filename);
    return new URL(link, 'http://127.0.0.1').pathname;
  }
  for (const [key, filename, type, source] of [
    ['logo', 'sinan-logo.png', 'image/png', 'ava.png'],
    ['favicon', 'sinan-favicon.ico', 'image/x-icon', 'favicon.ico'],
  ]) {
    if (!basic[key]) basic[key] = await articleAsset(filename, type, source);
  }
  const newBasic = JSON.stringify({ ...basic, title: siteTitle, subtitle: description, language: 'zh-CN' });
  if (system.data.basic !== newBasic) {
    await api('PUT', configMaps + '/system', { ...system, data: { ...system.data, basic: newBasic } });
  }
  if (setting.metadata.annotations?.['sinan.blog/theme-configured'] !== 'true') {
    const cover = await articleAsset('sinan-cover.png', 'image/png', 'bg2.png');
    const basics = JSON.parse(setting.data?.basics || '{}');
    const top = JSON.parse(setting.data?.top || '{}');
    const layout = JSON.parse(setting.data?.layout || '{}');
    const tool = JSON.parse(setting.data?.tool || '{}');
    const data = {
      ...setting.data,
      basics: JSON.stringify({ ...basics, siteTitle, siteStartTime: '2024-05-06' }),
      top: JSON.stringify({
        ...top, moment: false,
        BannerLeft: {
          ...top.BannerLeft,
          bannersTitleBig: '<div class="banners-title-big">' + siteTitle + '</div>',
          bannersTitleSmall: description,
        },
        BannerRight: {
          ...top.BannerRight,
          todayRecommend: true,
          todayRecommendContent: {
            todayRecommendUrl: '/archives',
            todayRecommendTitle: '技术笔记与生活随记',
            todayRecommendCover: cover,
            todayRecommendxTitle: '文章归档',
          },
        },
      }),
      layout: JSON.stringify({ ...layout, postRandomImg: cover }),
      tool: JSON.stringify({ ...tool, nav_music: { ...tool.nav_music, nav_musicEnable: false } }),
    };
    await api('PUT', configMaps + '/' + theme + '-configMap', {
      ...setting, data,
      metadata: {
        ...setting.metadata,
        annotations: { ...setting.metadata.annotations, 'sinan.blog/theme-configured': 'true' },
      },
    });
  }

  const menuPath = website + '/menuitems/35869bd3-33b5-448b-91ee-cf6517a59644';
  const sampleCategory = await api('GET', menuPath, null, true);
  if (sampleCategory?.spec.href === '/categories/default') {
    const { targetRef, ...spec } = sampleCategory.spec;
    await api('PUT', menuPath, { ...sampleCategory, spec: { ...spec, href: '/categories', displayName: '分类' } });
  }
}

async function migrateRedirects(api, records) {
  await ensurePlugin(api, 'redirects', 'redirects-0.3.0.jar');
  const rules = new Map([
    ['/index.html', '/'], ['/posts.html', '/archives'], ['/posts/1.html', '/archives'],
    ['/timeline.html', '/archives'], ['/categories/Python/1.html', '/categories/python'],
    ['/categories/Vue/1.html', '/categories/vue'], ['/categories/Webkuangjia/1.html', '/categories/web-framework'],
    ['/tags/Python/1.html', '/tags/python'], ['/tags/Vue/1.html', '/tags/vue'],
    ['/tags/FastApi/1.html', '/tags/fastapi'], ['/tags/1/', '/tags'],
  ]);
  for (const record of records) {
    if (!record.oldUrl || record.draft) continue;
    const destination = record.type === 'page' ? '/' + record.slug : '/archives/' + record.slug;
    rules.set(record.oldUrl.replace(/\/$/, ''), destination);
    if (record.type === 'post') {
      const url = '/' + record.source.replace(/\.md$/, '.html').replace(/\/README\.html$/, '/index.html');
      rules.set(url, destination);
      if (!url.endsWith('/index.html')) rules.set(url.slice(0, -5), destination);
      if (record.oldUrl.endsWith('.html')) rules.set(record.oldUrl.slice(0, -5), destination);
    }
  }

  const endpoint = '/apis/console.api.redirects.halo.run/v1alpha1/plugins/redirects/rules';
  const current = await api('GET', endpoint);
  const existing = new Set(current.items.map((rule) => rule.fromPath));
  const lines = ['fromPath,toPath,statusCode,note,matchType'];
  for (const [from, to] of rules) {
    if (!existing.has(from)) lines.push([from, to, '301', 'VuePress', 'EXACT'].join(','));
  }
  if (lines.length > 1) {
    const form = new FormData();
    form.set('file', new Blob([lines.join('\n')], { type: 'text/csv' }), 'vuepress.csv');
    await api('POST', endpoint + '/import?mode=append', form);
  }
  console.log('已配置 ' + rules.size + ' 条旧链接规则。');
}

async function taxonomy(api, kind, names) {
  const collection = core + '/' + (kind === 'Category' ? 'categories' : 'tags');
  const entries = (await api('GET', collection + '?page=0&size=0')).items;
  const ids = new Map(entries.map((item) => [item.spec.displayName, item.metadata.name]));
  for (const displayName of names) {
    if (ids.has(displayName)) continue;
    const slug = displayName === 'Web框架' ? 'web-framework' : slugFor(displayName);
    const name = 'sinan-' + slug;
    const spec = { displayName, slug, ...(kind === 'Category' && { priority: 0 }) };
    await api('POST', collection, model('content.halo.run/v1alpha1', kind, name, spec));
    ids.set(displayName, name);
  }
  return ids;
}

async function migrateRecord(api, record, categoryIds, tagIds, existing) {
  const page = record.type === 'page';
  const collection = page ? 'singlepages' : 'posts';
  const wrapper = page ? 'page' : 'post';
  const endpoint = consoleApi + '/' + collection;
  const seed = page && existing?.metadata.name === seedAbout && existing.spec.headSnapshot === seedAboutSnapshot;
  const markers = { [sourceKey]: record.source, [pendingKey]: 'true' };
  if (existing && !seed && existing.metadata.annotations?.[sourceKey] !== record.source) {
    throw new Error('目标站点已有同名页面，已保留原内容 ' + record.slug);
  }
  if (existing && !seed && !existing.metadata.annotations?.[pendingKey]) {
    console.log('已导入 ' + record.title);
    return;
  }
  if (seed) {
    existing = await api('PUT', endpoint + '/' + seedAbout, {
      page: {
        ...existing,
        metadata: { ...existing.metadata, annotations: { ...existing.metadata.annotations, ...markers } },
        spec: { ...existing.spec, title: record.title, allowComment: false },
      },
      content: record.content,
    });
  } else if (!existing) {
    const spec = {
      title: record.title, slug: record.slug, visible: 'PUBLIC',
      publish: false, deleted: false, pinned: false, allowComment: false,
      excerpt: { autoGenerate: true },
      ...(!page && {
        publishTime: record.publishTime,
        categories: record.categories.map((name) => categoryIds.get(name)),
        tags: record.tags.map((name) => tagIds.get(name)),
        priority: 0,
      }),
    };
    const resource = model('content.halo.run/v1alpha1', page ? 'SinglePage' : 'Post',
      'sinan-' + record.slug, spec, markers);
    existing = await api('POST', endpoint, { [wrapper]: resource, content: record.content });
  } else if (!existing.spec.headSnapshot) {
    existing = await api('PUT', endpoint + '/' + existing.metadata.name + '/content', record.content);
  }
  const name = existing.metadata.name;
  if (!record.draft && (!existing.spec.publish || existing.spec.headSnapshot !== existing.spec.releaseSnapshot)) {
    await api('PUT', endpoint + '/' + name + '/publish');
  }
  const latest = await api('GET', core + '/' + collection + '/' + name);
  delete latest.metadata.annotations[pendingKey];
  await api('PUT', core + '/' + collection + '/' + name, latest);
  console.log('已迁移 ' + record.title);
}

async function ensureAnnouncement(api, pages) {
  if (pages.some((page) => page.spec.slug === announcementSlug && !page.spec.deleted
    && !page.metadata.annotations?.[pendingKey])) return;

  const existing = pages.find((page) => page.metadata.name === 'sinan-' + announcementSlug);
  if (existing?.spec.deleted) return;
  const content = rendered(`🎉🎉🎉 我想告诉你我是谁

---

### Connect

- 我是列表一号
- 我是列表二号

---

- [connect](https://www.baidu.com/)
- 列表2
`);
  await migrateRecord(api, {
    type: 'page', source: 'announcement', slug: announcementSlug, title: '公告', draft: false, content,
  }, new Map(), new Map(), existing);
}

async function main() {
  const { records, description } = await prepareContent();
  if (args.has('--check')) {
    for (const { title, source, slug } of records) console.log(source + ' → ' + slug + ' (' + title + ')');
    console.log(records.length + ' 项内容通过检查。');
    return;
  }

  const configureKodoOnly = args.has('--configure-kodo');
  const kodo = configureKodoOnly ? kodoSettings() : null;
  const local = args.has('--local');
  const origin = new URL(process.env.HALO_URL || 'http://127.0.0.1:' + (process.env.HALO_LOCAL_PORT || 8090));
  const token = process.env.HALO_TOKEN;
  const localKodo = configureKodoOnly && origin.protocol === 'http:'
    && ['127.0.0.1', '[::1]', 'localhost'].includes(origin.hostname);
  if (!local && (!token || (!localKodo && origin.protocol !== 'https:') || origin.username || origin.password)) {
    throw new Error('请提供 HALO_TOKEN 和 HALO_URL。远程 Halo 地址须使用 HTTPS。');
  }
  const send = local ? await localSession(origin, siteTitle) :
    (path, options) => fetch(new URL(path, origin), {
      ...options, redirect: 'error', headers: { ...options.headers, Authorization: 'Bearer ' + token },
    });

  async function api(method, path, body, allowMissing = false) {
    const headers = { Accept: 'application/json' };
    if (body && !(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(body);
    }
    const response = await send(path, { method, headers, body: body || undefined,
      signal: AbortSignal.timeout(50_000) });
    if (response.status === 404 && allowMissing) return null;
    if (!response.ok) {
      const details = configureKodoOnly ? {} : await response.json().catch(() => ({}));
      throw new Error(method + ' ' + path + ' → HTTP ' + response.status
        + (details.detail ? ' ' + details.detail : ''));
    }
    const payload = await response.text();
    return payload ? JSON.parse(payload) : null;
  }

  if (kodo) {
    await ensurePlugin(api, kodoPluginName, makeKodoPluginUpload);
    await configureKodo(api, kodo);
    console.log(`七牛云 Kodo 已设置为默认附件策略。新附件保存到 ${kodo.bucket}/${kodo.location}/。`);
    return;
  }

  const pages = (await api('GET', core + '/singlepages?page=0&size=0')).items;
  if (args.has('--announcement-only')) {
    await ensureAnnouncement(api, pages);
    return;
  }

  await configure(api, description);
  const categoryIds = await taxonomy(api, 'Category', new Set(records.flatMap((record) => record.categories)));
  const tagIds = await taxonomy(api, 'Tag', new Set(records.flatMap((record) => record.tags)));
  const posts = (await api('GET', core + '/posts?page=0&size=0')).items;
  for (const record of records) {
    const existing = (record.type === 'page' ? pages : posts).find((item) => item.spec.slug === record.slug);
    await migrateRecord(api, record, categoryIds, tagIds, existing);
  }
  await ensureAnnouncement(api, pages);
  const sample = posts.find((item) => item.metadata.name === seedPost && item.spec.publish
    && item.spec.headSnapshot === seedPostSnapshot);
  if (sample) await api('PUT', consoleApi + '/posts/' + seedPost + '/unpublish');
  await migrateRedirects(api, records);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
