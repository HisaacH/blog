import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { promisify } from 'node:util';
import { HttpError } from './blog.mjs';

const derive = promisify(scrypt);
const options = { N: 2 ** 17, r: 8, p: 1, maxmem: 160 * 1024 * 1024 };
const lifetime = 8 * 60 * 60 * 1000;
const loginWindow = 15 * 60 * 1000;

export async function createAuth({ username, password, secure, trustedProxy }) {
  const salt = randomBytes(16);
  const expected = await derive(password, salt, 32, options);
  const cookieName = secure ? '__Secure-blog_admin' : 'blog_admin';
  const attributes = '; Path=/admin; HttpOnly; SameSite=Strict' + (secure ? '; Secure' : '');
  const sessions = new Map();
  const attempts = new Map();
  let verifying = false;

  function tokenFor(request) {
    const cookies = (request.headers.cookie || '').split(';');
    return cookies.map((cookie) => cookie.trim()).find((cookie) => cookie.startsWith(cookieName + '='))
      ?.slice(cookieName.length + 1);
  }

  function active(request) {
    return (sessions.get(tokenFor(request)) ?? 0) > Date.now();
  }

  async function login(request, response, body) {
    const address = request.socket.remoteAddress;
    const forwarded = request.headers['x-real-ip'];
    const client = address === trustedProxy && isIP(forwarded || '') ? forwarded : address;
    const now = Date.now();
    for (const [key, value] of attempts) {
      if (value.until <= now) attempts.delete(key);
    }
    const attempt = attempts.get(client) ?? { count: 0, until: now + loginWindow };
    if (attempt.count >= 8 || verifying || (!attempts.has(client) && attempts.size >= 4096)) {
      throw new HttpError(429, '登录尝试过于频繁，请稍后再试。');
    }
    if (typeof body?.password !== 'string' || Buffer.byteLength(body.password) > 512) {
      throw new HttpError(400, '请输入管理员账户和密码。');
    }

    attempts.set(client, attempt);
    verifying = true;
    try {
      const actual = await derive(body.password, salt, 32, options);
      if (!timingSafeEqual(actual, expected) || body.username !== username) {
        attempt.count += 1;
        throw new HttpError(401, '账户或密码错误。');
      }
      attempts.delete(client);
      sessions.delete(tokenFor(request));
      for (const [token, expiresAt] of sessions) {
        if (expiresAt <= now) sessions.delete(token);
      }
      if (sessions.size >= 20) sessions.delete(sessions.keys().next().value);
      const token = randomBytes(32).toString('base64url');
      sessions.set(token, now + lifetime);
      response.setHeader('Set-Cookie', `${cookieName}=${token}; Max-Age=${lifetime / 1000}${attributes}`);
    } finally {
      verifying = false;
    }
  }

  function logout(request, response) {
    sessions.delete(tokenFor(request));
    response.setHeader('Set-Cookie', `${cookieName}=; Max-Age=0${attributes}`);
  }

  return { active, login, logout };
}
