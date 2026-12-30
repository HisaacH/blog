const get = (id) => document.getElementById(id);
const login = get('login');
const workspace = get('workspace');
const logout = get('logout');
const loginForm = get('login-form');
const editor = get('editor');
const pathInput = get('path');
const markdown = get('markdown');
const search = get('search');
const articles = get('articles');
const preview = get('preview');
const writeMode = get('write-mode');
const previewMode = get('preview-mode');
const status = get('status');
let paths = [];
let selected = null;
let busy = false;

function notify(message = '', error = false) {
  status.textContent = message;
  status.classList.toggle('error', error);
}

async function api(route, body) {
  const options = body === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
  const response = await fetch('/admin/api/' + route, options);
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 401 && route !== 'login') showSession(false);
    throw new Error(data.error);
  }
  return data;
}

function showSession(authenticated) {
  login.hidden = authenticated;
  workspace.hidden = !authenticated;
  logout.hidden = !authenticated;
}

function setBusy(value) {
  busy = value;
  for (const control of document.querySelectorAll('button')) control.disabled = value;
  syncFields();
}

function syncFields() {
  pathInput.readOnly = busy || selected?.revision !== null;
  markdown.readOnly = busy;
}

async function task(action) {
  if (busy) return;
  setBusy(true);
  try {
    await action();
  } catch (error) {
    notify(error.message, true);
  } finally {
    setBusy(false);
  }
}

function pendingEdits() {
  return selected && (pathInput.value !== selected.path || markdown.value !== selected.content);
}

function canLeave() {
  return !pendingEdits() || window.confirm('当前编辑尚未发布。要放弃这些更改吗？');
}

function renderList() {
  const query = search.value.trim().toLocaleLowerCase();
  const visible = paths.filter((path) => path.toLocaleLowerCase().includes(query));
  articles.replaceChildren();
  get('empty-list').hidden = visible.length > 0;
  for (const path of visible) {
    const row = document.createElement('li');
    const button = document.createElement('button');
    const name = document.createElement('span');
    const folder = document.createElement('span');
    const separator = path.lastIndexOf('/');
    name.textContent = path.slice(separator + 1);
    folder.textContent = separator < 0 ? 'blogs/' : path.slice(0, separator);
    folder.className = 'folder';
    button.type = 'button';
    button.className = 'article';
    button.disabled = busy;
    if (selected?.path === path) button.setAttribute('aria-current', 'true');
    button.append(name, folder);
    button.addEventListener('click', () => {
      if (busy || !canLeave()) return;
      task(async () => {
        const article = await api('article?' + new URLSearchParams({ path }));
        select({ path, ...article });
        notify();
      });
    });
    row.append(button);
    articles.append(row);
  }
}

function setMode(writing) {
  writeMode.setAttribute('aria-pressed', String(writing));
  previewMode.setAttribute('aria-pressed', String(!writing));
  markdown.hidden = !writing;
  preview.hidden = writing;
}

function select(article) {
  selected = article;
  pathInput.value = article.path;
  markdown.value = article.content;
  editor.hidden = false;
  get('empty-editor').hidden = true;
  setMode(true);
  renderList();
  syncFields();
}

async function loadList() {
  paths = (await api('articles')).articles;
  renderList();
}

loginForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(loginForm));
  task(async () => {
    await api('login', values);
    loginForm.reset();
    showSession(true);
    notify();
    await loadList();
  });
});

logout.addEventListener('click', () => {
  if (!canLeave()) return;
  task(async () => {
    await api('logout', {});
    selected = null;
    editor.reset();
    editor.hidden = true;
    get('empty-editor').hidden = false;
    showSession(false);
    notify('已退出登录。');
  });
});

get('new-article').addEventListener('click', () => {
  if (!canLeave()) return;
  const date = new Date().toLocaleDateString('sv-SE');
  select({
    path: '',
    revision: null,
    content: `---\ntitle: 新文章\ndate: ${date}\ntags: []\ncategories: []\n---\n\n`,
  });
  notify();
  pathInput.focus();
});

search.addEventListener('input', renderList);
writeMode.addEventListener('click', () => setMode(true));
previewMode.addEventListener('click', () => task(async () => {
  const result = await api('preview', { content: markdown.value });
  preview.innerHTML = result.html;
  setMode(false);
}));

editor.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!selected) return;
  task(async () => {
    const path = pathInput.value.trim();
    const content = markdown.value;
    notify('正在构建并发布，请保持此页面打开…');
    const { revision } = await api('article', { path, content, revision: selected.revision });
    select({ path, content, revision });
    notify('已发布。');
    await loadList();
  });
});

window.addEventListener('beforeunload', (event) => {
  if (!pendingEdits()) return;
  event.preventDefault();
  event.returnValue = '';
});

task(async () => {
  const { authenticated } = await api('session');
  showSession(authenticated);
  if (authenticated) await loadList();
  notify();
});
