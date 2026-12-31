import { execFile } from 'node:child_process';
import { cp, lstat, mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { promisify } from 'node:util';
import { compressVersionedAssets } from './static-assets.mjs';

const run = promisify(execFile);
const generated = new Set(['.cache', '.temp', 'dist']);
const defaultTimeoutMs = 300_000;

export async function discardBuild(build) {
  if (build) {
    await rm(build.work, { recursive: true, force: true }).catch((error) => console.error(error));
  }
}

export async function buildVuePress(root, { prepare, halo = false } = {}) {
  const timeoutMs = Number(process.env.BLOG_BUILD_TIMEOUT_MS || defaultTimeoutMs);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647) {
    throw new Error('BLOG_BUILD_TIMEOUT_MS 须为有效的毫秒数。');
  }
  const work = await mkdtemp(join(tmpdir(), 'vuepress-blog-'));
  try {
    const config = join(root, '.vuepress');
    const skipGenerated = (file) => !generated.has(relative(config, file).split(/[\\/]/)[0]);
    await Promise.all([
      cp(config, join(work, '.vuepress'), { recursive: true, filter: skipGenerated }),
      cp(join(root, 'blogs'), join(work, 'blogs'), {
        recursive: true,
        filter: async (file) => !(await lstat(file)).isSymbolicLink(),
      }),
      cp(join(root, 'docs'), join(work, 'docs'), { recursive: true }),
      cp(join(root, 'README.md'), join(work, 'README.md')),
      symlink(join(root, 'node_modules'), join(work, 'node_modules'), 'junction'),
    ]);
    if (prepare) await prepare(work);
    const gitDir = halo
      ? await run('git', ['rev-parse', '--absolute-git-dir'], { cwd: root, timeout: 5000 })
        .then(({ stdout }) => stdout.trim()).catch(() => '')
      : '';
    const dist = join(work, 'dist');
    const build = run(process.execPath, [join(root, 'node_modules/vuepress/bin/vuepress.js'), 'build', '.', '--dest', dist], {
      cwd: work,
      env: {
        PATH: process.env.PATH,
        NODE_ENV: 'production',
        BLOG_HERO_URL: process.env.BLOG_HERO_URL || '',
        BLOG_DEFAULT_COVER_URL: process.env.BLOG_DEFAULT_COVER_URL || '',
        BLOG_FONT_URL: process.env.BLOG_FONT_URL || '',
        BLOG_BRAND_ASSET_BASE_URL: process.env.BLOG_BRAND_ASSET_BASE_URL || '',
        ...(halo && { BLOG_BUILD_FROM_HALO: '1' }),
        ...(gitDir && { GIT_DIR: gitDir, GIT_WORK_TREE: work }),
      },
      timeout: timeoutMs,
      maxBuffer: 2 * 1024 * 1024,
    });
    build.child.stdout?.pipe(process.stdout, { end: false });
    build.child.stderr?.pipe(process.stderr, { end: false });
    await build.catch((error) => {
      if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') {
        throw new Error('VuePress 构建日志超过缓冲区上限。', { cause: error });
      }
      if (error.killed) throw new Error(`VuePress 构建超过 ${timeoutMs} ms，已终止。`, { cause: error });
      if (error.signal) throw new Error(`VuePress 构建进程收到 ${error.signal}。`, { cause: error });
      if (typeof error.code === 'number') throw new Error(`VuePress 构建退出码为 ${error.code}。`, { cause: error });
      throw error;
    });
    await lstat(join(dist, 'index.html'));
    await compressVersionedAssets(dist);
    return { work, dist };
  } catch (error) {
    await discardBuild({ work });
    throw new Error(`VuePress 构建失败。${error.message}`, { cause: error });
  }
}
