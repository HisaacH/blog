import { open } from 'node:fs/promises';
import { createServer } from 'node:http';
import { isIP } from 'node:net';
import { extname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import MarkdownIt from 'markdown-it';
import { createAuth } from './auth.mjs';
import { HttpError, openBlog, validateMarkdown } from './blog.mjs';
import { haloOrigin, openHaloBlog } from './halo-blog.mjs';
import { assetEncodings, isVersionedAsset } from './static-assets.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const adminDirectory = fileURLToPath(new URL('./public/', import.meta.url));
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.avif': 'image/avif', '.woff': 'font/woff', '.woff2': 'font/woff2', '.otf': 'font/otf',
  '.ttf': 'font/ttf', '.wasm': 'application/wasm', '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
};
const adminFiles = { '/admin/': 'index.html', '/admin/admin.css': 'admin.css', '/admin/admin.js': 'admin.js' };
const legacyImages = new Map([
  ['/sinan-anime-coast.png', 'https://oss.isaacyn.cn/blog/sinan-anime-coast.png'],
  ['/bg2.png', 'https://oss.isaacyn.cn/blog/bg2.png'],
]);
const preview = new MarkdownIt({ html: false, linkify: true });

function settings(halo) {
  const port = Number(process.env.BLOG_PORT ?? (halo ? '8080' : '8787'));
  const host = process.env.BLOG_HOST || '127.0.0.1';
  const origin = new URL(process.env.BLOG_ORIGIN || `http://127.0.0.1:${port}`);
  const username = process.env.BLOG_ADMIN_USERNAME?.trim();
  const password = process.env.BLOG_ADMIN_PASSWORD;
  const trustedProxy = process.env.BLOG_TRUSTED_PROXY;
  const secure = origin.protocol === 'https:';
  const loopback = ['127.0.0.1', 'localhost', '::1', '[::1]'];

  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('BLOG_PORT 无效。');
  if (origin.pathname !== '/' || origin.search || origin.hash || origin.username || origin.password) {
    throw new Error('BLOG_ORIGIN 只能包含协议、域名和可选端口。');
  }
  if (!secure && origin.protocol !== 'http:') {
    throw new Error('BLOG_ORIGIN 须使用 http:// 或 https://。');
  }
  if (!halo && !secure && (!loopback.includes(origin.hostname) || !loopback.includes(host))) {
    throw new Error('本机预览可用 HTTP，线上部署请设置 HTTPS 的 BLOG_ORIGIN。');
  }
  if (trustedProxy && !isIP(trustedProxy)) throw new Error('BLOG_TRUSTED_PROXY 必须是代理的 IP 地址。');

  if (halo) {
    const upstream = haloOrigin(process.env.HALO_URL || 'http://127.0.0.1:8090');
    const publicOrigin = haloOrigin(process.env.HALO_PUBLIC_URL || process.env.HALO_EXTERNAL_URL || upstream);
    const refreshMs = Number(process.env.HALO_SYNC_INTERVAL_MS || '15000');

    if (!Number.isInteger(refreshMs) || refreshMs < 1000 || refreshMs > 3_600_000) {
      throw new Error('HALO_SYNC_INTERVAL_MS 必须介于 1000 和 3600000 毫秒。');
    }
    return { port, host, origin: origin.origin, halo: { upstream, publicOrigin, refreshMs } };
  }

  if (!username || !password || password.length < 16 || Buffer.byteLength(password) > 512) {
    throw new Error('请设置 BLOG_ADMIN_USERNAME 和至少 16 个字符的 BLOG_ADMIN_PASSWORD。');
  }

  return { port, host, origin: origin.origin, secure, username, password, trustedProxy };
}

function json(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(data));
}

async function readJson(request, limit = 2 * 1024 * 1024) {
  if (request.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    throw new HttpError(415, '请发送 JSON 数据。');
  }

  const chunks = [];
  let size = 0;

  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) {
      request.resume();
      throw new HttpError(413, '提交内容太大。');
    }
    chunks.push(chunk);
  }

  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    return body;
  } catch {
    throw new HttpError(400, '提交的数据格式无效。');
  }
}

async function sendFile(request, response, directory, filename, status = 200) {
  const versioned = status === 200 && isVersionedAsset(filename);
  const variants = versioned ? assetEncodings(request.headers['accept-encoding']) : [];
  for (const { suffix, encoding } of [...variants, { suffix: '', encoding: undefined }]) {
    const file = await open(join(directory, filename + suffix), 'r').catch((error) => {
      if (['ENOENT', 'ENOTDIR', 'ENAMETOOLONG'].includes(error.code)) return null;
      throw error;
    });
    if (!file) continue;

    const info = await file.stat().catch(async (error) => {
      await file.close();
      throw error;
    });
    if (!info.isFile()) {
      await file.close();
      continue;
    }

    response.writeHead(status, {
      'Content-Type': types[extname(filename).toLowerCase()] || 'application/octet-stream',
      'Content-Length': info.size,
      ...(versioned && { 'Cache-Control': 'public, max-age=31536000, immutable', Vary: 'Accept-Encoding' }),
      ...(encoding && { 'Content-Encoding': encoding }),
    });

    if (request.method === 'HEAD') {
      await file.close();
      response.end();
    } else {
      await pipeline(file.createReadStream(), response);
    }
    return true;
  }
  return false;
}

function readPath(url) {
  let path;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    throw new HttpError(400, '无效的请求路径。');
  }

  if (/[\\\p{Cc}]/u.test(path) || path.split('/').slice(1).some((part) => part.startsWith('.'))) {
    throw new HttpError(404, '页面不存在。');
  }

  return path;
}

async function start() {
  const config = settings(process.argv.includes('--halo'));
  const auth = config.halo ? null : await createAuth(config);

  delete process.env.BLOG_ADMIN_PASSWORD;
  delete config.password;

  console.log('正在构建博客...');

  const blog = config.halo
    ? await openHaloBlog(root, config.halo)
    : await openBlog(root);

  async function admin(request, response, url, path) {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Robots-Tag', 'noindex, nofollow');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Content-Security-Policy', [
      "default-src 'none'", "script-src 'self'", "style-src 'self'",
      "img-src 'self' https:", "connect-src 'self'", "form-action 'self'",
      "base-uri 'none'", "frame-ancestors 'none'",
    ].join('; '));

    const { method } = request;

    if (method === 'GET' || method === 'HEAD') {
      if (path === '/admin') {
        response.writeHead(308, { Location: '/admin/' }).end();
        return;
      }
      if (Object.hasOwn(adminFiles, path) && await sendFile(request, response, adminDirectory, adminFiles[path])) return;
    }

    if (!path.startsWith('/admin/api/')) throw new HttpError(404, '页面不存在。');

    if (method === 'POST' && request.headers.origin !== config.origin) {
      throw new HttpError(403, '请通过配置的站点地址操作。');
    }

    if (method === 'GET' && path === '/admin/api/session') {
      json(response, 200, { authenticated: auth.active(request) });
      return;
    }

    if (method === 'POST' && path === '/admin/api/login') {
      await auth.login(request, response, await readJson(request, 8 * 1024));
      json(response, 200, { authenticated: true });
      return;
    }

    if (!auth.active(request)) throw new HttpError(401, '请登录管理员账户。');

    if (method === 'POST' && path === '/admin/api/logout') {
      auth.logout(request, response);
      json(response, 200, { authenticated: false });
    } else if (method === 'GET' && path === '/admin/api/articles') {
      json(response, 200, { articles: await blog.list() });
    } else if (method === 'GET' && path === '/admin/api/article') {
      const article = await blog.read(url.searchParams.get('path'));
      if (!article) throw new HttpError(404, '文章不存在。');
      json(response, 200, article);
    } else if (method === 'POST' && path === '/admin/api/preview') {
      const content = validateMarkdown((await readJson(request)).content);
      const body = content.replace(/^\uFEFF?---[ \t]*\r?\n(?:[^\n]*\n)*?---[ \t]*(?:\r?\n|$)/, '');
      json(response, 200, { html: preview.render(body) });
    } else if (method === 'POST' && path === '/admin/api/article') {
      json(response, 200, await blog.publish(await readJson(request)));
    } else {
      throw new HttpError(404, '接口不存在。');
    }
  }

  async function handle(request, response) {
    response.setHeader('X-Content-Type-Options', 'nosniff');

    const url = new URL(request.url, config.origin);
    const path = readPath(url);

    if (path === '/admin' || path.startsWith('/admin/')) {
      if (config.halo) {
        if ((path === '/admin' || path === '/admin/') && ['GET', 'HEAD'].includes(request.method)) {
          response.writeHead(302, { Location: config.halo.publicOrigin + '/console' }).end();
          return;
        }
        throw new HttpError(404, '页面不存在。');
      }
      await admin(request, response, url, path);
      return;
    }

    if (!['GET', 'HEAD'].includes(request.method)) throw new HttpError(405, '此页面仅供浏览。');

    response.setHeader('Cache-Control', 'no-cache');

    const redirect = blog.redirect?.(path) ?? legacyImages.get(path);
    if (redirect) {
      response.writeHead(302, { Location: redirect + url.search }).end();
      return;
    }

    const directory = blog.directory;
    if (!directory) {
      response.setHeader('Cache-Control', 'no-store');
      response.setHeader('Retry-After', '30');
      throw new HttpError(503, '博客正在生成，请稍后刷新。');
    }

    const file = path.slice(1);
    const candidates = path.endsWith('/')
      ? [file + 'index.html']
      : [file, file + '.html', file + '/index.html'];

    for (const candidate of candidates) {
      if (await sendFile(request, response, directory, candidate)) return;
    }

    if (path.startsWith('/assets/') && blog.previousDirectory
      && await sendFile(request, response, blog.previousDirectory, file)) return;

    if (!await sendFile(request, response, directory, '404.html', 404)) {
      throw new HttpError(404, '页面不存在。');
    }
  }

  const server = createServer({ requestTimeout: 30_000, headersTimeout: 15_000 }, (request, response) => {
    handle(request, response).catch((error) => {
      if (response.headersSent) {
        response.destroy();
        return;
      }

      if (!(error instanceof HttpError)) console.error(error);

      json(response, error.status || 500, {
        error: error instanceof HttpError ? error.message : '服务器暂时无法完成操作。',
      });
    });
  });

  server.once('error', async (error) => {
    console.error(error);
    await blog.close();
    process.exitCode = 1;
  });

  server.listen(config.port, config.host, () => console.log(
    config.halo
      ? `VuePress 博客 ${config.origin}/`
      : `博客管理后台 ${config.origin}/admin/`,
  ));

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => server.close(() => blog.close()));
  }
}

// 修改：输出完整错误堆栈，方便定位 VuePress 构建失败原因
start().catch((error) => {
  console.error('博客构建或启动失败：');
  console.error(error.stack || error);
  process.exitCode = 1;
});
