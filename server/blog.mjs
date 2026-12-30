import { createHash } from 'node:crypto';
import {
  link, lstat, mkdir, mkdtemp, readFile, readdir, rename, writeFile,
} from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { buildVuePress, discardBuild as discard } from './vuepress.mjs';

const limit = 256 * 1024;

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function validateMarkdown(content) {
  if (typeof content !== 'string' || content.includes('\0')) {
    throw new HttpError(400, '请输入有效的 Markdown 文本。');
  }
  if (Buffer.byteLength(content) > limit) {
    throw new HttpError(413, 'Markdown 文件不能超过 256 KB。');
  }
  return content;
}

function articleParts(path) {
  if (typeof path !== 'string' || !path.endsWith('.md') || Buffer.byteLength(path) > 768) {
    throw new HttpError(400, '请输入相对于 blogs/ 的 Markdown 文件路径。');
  }
  const parts = path.split('/');
  const invalid = parts.some((part) => (
    !part || part.startsWith('.') || part.endsWith('.') || part.trim() !== part
    || /[\\:*?"<>|\p{Cc}]/u.test(part) || Buffer.byteLength(part) > 255
  ));
  if (invalid) throw new HttpError(400, 'Markdown 文件路径无效。');
  return parts;
}

async function entry(path) {
  return lstat(path).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
}

async function listArticles(directory, prefix = '') {
  const files = [];
  for (const item of await readdir(directory, { withFileTypes: true })) {
    if (item.name.startsWith('.')) continue;
    const path = prefix + item.name;
    if (item.isDirectory()) files.push(...await listArticles(join(directory, item.name), path + '/'));
    if (item.isFile() && item.name.endsWith('.md')) files.push(path);
  }
  return files;
}

export async function openBlog(root) {
  const source = join(root, 'blogs');
  if (!(await entry(source))?.isDirectory()) throw new Error('blogs/ 必须是一个目录。');
  let current;
  let previous;
  let publishing = false;

  async function readArticle(path) {
    let location = source;
    const parts = articleParts(path);
    for (const part of parts.slice(0, -1)) {
      location = join(location, part);
      const info = await entry(location);
      if (!info) return null;
      if (!info.isDirectory()) throw new HttpError(400, '文章目录无效。');
    }
    location = join(location, parts.at(-1));
    const info = await entry(location);
    if (!info) return null;
    if (!info.isFile()) throw new HttpError(400, '文章路径必须指向普通文件。');
    if (info.size > limit) throw new HttpError(413, 'Markdown 文件不能超过 256 KB。');
    const bytes = await readFile(location);
    return { content: bytes.toString('utf8'), revision: createHash('sha256').update(bytes).digest('hex') };
  }

  async function build(change) {
    try {
      return await buildVuePress(root, {
        prepare: change && (async (work) => {
          const file = join(work, 'blogs', ...articleParts(change.path));
          await mkdir(dirname(file), { recursive: true });
          await writeFile(file, change.content, 'utf8');
        }),
      });
    } catch (error) {
      throw new HttpError(422, 'VuePress 构建失败。请检查 Markdown、文章头部和服务日志后重试。');
    }
  }

  function assertRevision(article, revision) {
    if ((article?.revision ?? null) !== revision) {
      throw new HttpError(409, '文件已变更或同名文件已存在。请保留编辑内容，刷新后再试。');
    }
  }

  async function publish({ path, content, revision }) {
    const parts = articleParts(path);
    validateMarkdown(content);
    if (!content.trim() || (revision !== null && !/^[a-f\d]{64}$/.test(revision ?? ''))) {
      throw new HttpError(400, '请输入正文并提供有效的文章版本。');
    }
    if (publishing) throw new HttpError(409, '另一篇文章正在发布，请稍后重试。');

    publishing = true;
    let candidate;
    let temporary;
    try {
      assertRevision(await readArticle(path), revision);
      candidate = await build({ path, content });
      assertRevision(await readArticle(path), revision);

      const destination = join(source, ...parts);
      await mkdir(dirname(destination), { recursive: true });
      temporary = await mkdtemp(join(dirname(destination), '.publish-'));
      const staged = join(temporary, basename(destination));
      await writeFile(staged, content, 'utf8');
      if (revision === null) {
        await link(staged, destination).catch((error) => {
          if (error.code === 'EEXIST') throw new HttpError(409, '同名文件已存在。');
          throw error;
        });
      } else {
        assertRevision(await readArticle(path), revision);
        await rename(staged, destination);
      }

      const expired = previous;
      previous = current;
      current = candidate;
      candidate = undefined;
      await discard(expired);
      return { revision: createHash('sha256').update(content).digest('hex') };
    } finally {
      if (temporary) await discard({ work: temporary });
      await discard(candidate);
      publishing = false;
    }
  }

  current = await build();
  return {
    list: async () => (await listArticles(source)).sort((left, right) => left.localeCompare(right, 'zh-CN')),
    read: readArticle,
    publish,
    get directory() { return current.dist; },
    get previousDirectory() { return previous?.dist; },
    close: () => Promise.all([discard(current), discard(previous)]),
  };
}
