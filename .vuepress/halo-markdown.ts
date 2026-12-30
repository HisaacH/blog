import type { Markdown } from '@vuepress/markdown';
import type { App } from 'vuepress';

export function restrictHaloMarkdown(md: Markdown) {
  const render = md.render.bind(md);
  const renderText = md.renderer.rules.text;
  md.renderer.rules.text = (tokens, index, options, env, renderer) => {
    const text = renderText
      ? renderText(tokens, index, options, env, renderer)
      : md.utils.escapeHtml(tokens[index].content);
    return env.haloPublishedMarkdown ? text.replaceAll('{', '&#123;') : text;
  };

  md.render = (source, env = {}) => {
    const haloPublishedMarkdown = source.startsWith('---\nhaloPublishedMarkdown: true\n');
    if (!haloPublishedMarkdown) return render(source, env);

    // VuePress also compiles HTML in Markdown as Vue templates. Halo-authored
    // Markdown may contain examples that should remain ordinary text.
    const previous = md.options.html;
    env.haloPublishedMarkdown = true;
    md.options.html = false;
    try {
      return render(source.replace(/^( {0,3}(?:`{3,}|~{3,})[^\r\n]*):no-v-pre\b/gm, '$1'), env);
    } finally {
      delete env.haloPublishedMarkdown;
      md.options.html = previous;
    }
  };
}

export function applyHaloUpdateTimes(app: App) {
  for (const page of app.pages) {
    const updatedTime = page.frontmatter.haloUpdatedTime;
    if (typeof updatedTime === 'number' && Number.isFinite(updatedTime)) {
      page.data.git = { ...page.data.git, updatedTime };
    }
  }
}
