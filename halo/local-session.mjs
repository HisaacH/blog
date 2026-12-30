import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const credentialsFile = new URL('./.local/admin-password', import.meta.url);
const username = 'isaac';

export async function localSession(origin, siteTitle) {
  if (origin.hostname !== '127.0.0.1' || origin.protocol !== 'http:') {
    throw new Error('本地初始化只接受 http://127.0.0.1。');
  }
  const setupUrl = new URL('/system/setup', origin);
  const setup = await fetch(setupUrl, { headers: { Accept: 'text/html' }, redirect: 'manual' });
  if (setup.status === 200) {
    const generated = 'H!' + randomBytes(24).toString('hex');
    await writeFile(credentialsFile, generated + '\n', { flag: 'wx', mode: 0o600 }).catch((error) => {
      if (error.code !== 'EEXIST') throw error;
    });
    const password = (await readFile(credentialsFile, 'utf8')).trim();
    const response = await fetch(setupUrl, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: new URLSearchParams({ username, password, siteTitle, language: 'zh-CN', externalUrl: origin.origin }),
      redirect: 'manual',
    });
    if (response.status !== 204) {
      throw new Error('本地 Halo 初始化失败，HTTP ' + response.status + '。请查看 Halo 日志。');
    }
  } else if (setup.status !== 302) {
    throw new Error('无法访问本地 Halo 初始化页面，HTTP ' + setup.status + '。');
  }

  const password = (await readFile(credentialsFile, 'utf8')).trim();
  const authorization = 'Basic ' + Buffer.from(username + ':' + password).toString('base64');
  return (path, options = {}) => {
    const headers = new Headers(options.headers);
    headers.set('Authorization', authorization);
    return fetch(new URL(path, origin), { ...options, headers, redirect: 'error' });
  };
}
