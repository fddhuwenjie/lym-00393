import * as fs from 'fs';
import * as path from 'path';
import { dump } from 'js-yaml';
import { ensureDir, writeFile, slugify } from './utils';

const DEFAULT_CONFIG = {
  title: 'My Awesome Site',
  description: 'A static site built with mysite generator',
  baseURL: '/',
  theme: 'default',
  permalink: '/posts/:slug/',
  port: 1313,
  language: 'zh-cn',
  author: 'Your Name'
};

const DEFAULT_POST = `---
title: "欢迎使用 mysite"
date: 2024-01-01
tags:
  - 欢迎
  - 入门
categories:
  - 教程
---

# 欢迎使用 mysite！

这是你的第一篇博客文章。**mysite** 是一个简单易用的静态站点生成器。

## 功能特性

- ✨ Markdown 文章，所见即所得
- 🎨 主题系统，轻松切换样式
- 🚀 增量构建，快速预览
- 🔄 开发服务器，实时刷新

## 代码示例

\`\`\`javascript
function hello(name) {
  console.log("Hello, " + name + "!");
}

hello("mysite");
\`\`\`

## 表格示例

| 功能 | 描述 | 状态 |
|------|------|------|
| Markdown | 支持 CommonMark 子集 | ✅ |
| 主题系统 | 可切换主题 | ✅ |
| 增量构建 | 只构建变更内容 | ✅ |

> 💡 **提示**: 使用 \`mysite serve\` 启动开发服务器，实时预览效果。

开始你的创作之旅吧！
`;

const ABOUT_PAGE = `---
title: "关于"
date: 2024-01-01
---

# 关于本站

这是一个使用 **mysite** 静态站点生成器创建的网站。

## 关于作者

你好！我是这个网站的作者。欢迎来到我的小站。
`;

const HEAD_PARTIAL = `<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{{ page.title }} - {{ site.title }}</title>
<meta name="description" content="{{ site.description }}">
<link rel="stylesheet" href="/css/style.css">
`;

const SINGLE_TEMPLATE = `<!DOCTYPE html>
<html lang="{{ site.language }}">
<head>
  {{> head }}
</head>
<body>
  {{> header }}
  
  <main class="container">
    <article class="post">
      <header class="post-header">
        <h1 class="post-title">{{ page.title }}</h1>
        {{# page.date }}
        <time class="post-date">{{ page.date }}</time>
        {{/ page.date }}
        {{# page.tags }}
        <div class="post-tags">
          <span class="tag">#{{ . }}</span>
        </div>
        {{/ page.tags }}
      </header>
      
      <div class="post-content">
        {{{ page.content }}}
      </div>
    </article>
  </main>
  
  {{> footer }}
</body>
</html>
`;

const LIST_TEMPLATE = `<!DOCTYPE html>
<html lang="{{ site.language }}">
<head>
  {{> head }}
</head>
<body>
  {{> header }}
  
  <main class="container">
    <section class="post-list">
      <h1 class="page-title">{{ site.title }}</h1>
      <p class="site-description">{{ site.description }}</p>
      
      <div class="posts">
        {{# posts }}
        <article class="post-summary">
          <h2 class="post-title">
            <a href="{{ url }}">{{ title }}</a>
          </h2>
          <time class="post-date">{{ date }}</time>
          <p class="post-excerpt">{{ excerpt }}</p>
          <a class="read-more" href="{{ url }}">阅读更多 →</a>
        </article>
        {{/ posts }}
        {{^ posts }}
        <p class="no-posts">暂无文章。</p>
        {{/ posts }}
      </div>
    </section>
  </main>
  
  {{> footer }}
</body>
</html>
`;

const HEADER_PARTIAL = `<header class="site-header">
  <div class="container">
    <a class="site-title" href="/">{{ site.title }}</a>
    <nav class="site-nav">
      <a href="/">首页</a>
      <a href="/about/">关于</a>
    </nav>
  </div>
</header>
`;

const FOOTER_PARTIAL = `<footer class="site-footer">
  <div class="container">
    <p>&copy; {{ site.title }}. Powered by mysite.</p>
  </div>
</footer>
`;

const DEFAULT_CSS = `/* Reset */
* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

body {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif;
  line-height: 1.6;
  color: #333;
  background-color: #f8f9fa;
}

.container {
  max-width: 800px;
  margin: 0 auto;
  padding: 0 20px;
}

/* Header */
.site-header {
  background: #fff;
  border-bottom: 1px solid #e8e8e8;
  padding: 20px 0;
  margin-bottom: 40px;
}

.site-header .container {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.site-title {
  font-size: 24px;
  font-weight: bold;
  color: #333;
  text-decoration: none;
}

.site-nav a {
  color: #666;
  text-decoration: none;
  margin-left: 20px;
}

.site-nav a:hover {
  color: #007bff;
}

/* Main */
main {
  min-height: calc(100vh - 200px);
  margin-bottom: 40px;
}

/* Post List */
.post-list .page-title {
  font-size: 32px;
  margin-bottom: 10px;
}

.site-description {
  color: #666;
  margin-bottom: 30px;
}

.post-summary {
  background: #fff;
  padding: 25px;
  margin-bottom: 20px;
  border-radius: 8px;
  box-shadow: 0 2px 8px rgba(0,0,0,0.06);
}

.post-summary .post-title {
  font-size: 22px;
  margin-bottom: 8px;
}

.post-summary .post-title a {
  color: #333;
  text-decoration: none;
}

.post-summary .post-title a:hover {
  color: #007bff;
}

.post-date {
  color: #999;
  font-size: 14px;
  display: block;
  margin-bottom: 10px;
}

.post-excerpt {
  color: #666;
  margin-bottom: 15px;
}

.read-more {
  color: #007bff;
  text-decoration: none;
  font-size: 14px;
}

.read-more:hover {
  text-decoration: underline;
}

.no-posts {
  color: #999;
  text-align: center;
  padding: 40px 0;
}

/* Single Post */
.post {
  background: #fff;
  padding: 40px;
  border-radius: 8px;
  box-shadow: 0 2px 8px rgba(0,0,0,0.06);
}

.post-header {
  border-bottom: 1px solid #eee;
  padding-bottom: 20px;
  margin-bottom: 30px;
}

.post-header .post-title {
  font-size: 32px;
  margin-bottom: 10px;
}

.post-tags {
  margin-top: 10px;
}

.tag {
  display: inline-block;
  background: #e9ecef;
  color: #495057;
  padding: 4px 10px;
  border-radius: 12px;
  font-size: 13px;
  margin-right: 8px;
}

.post-content {
  font-size: 16px;
  line-height: 1.8;
}

.post-content h1,
.post-content h2,
.post-content h3,
.post-content h4,
.post-content h5,
.post-content h6 {
  margin: 24px 0 16px;
  font-weight: 600;
}

.post-content h1 { font-size: 28px; }
.post-content h2 { font-size: 24px; }
.post-content h3 { font-size: 20px; }

.post-content p {
  margin-bottom: 16px;
}

.post-content ul,
.post-content ol {
  margin-bottom: 16px;
  padding-left: 24px;
}

.post-content li {
  margin-bottom: 8px;
}

.post-content blockquote {
  border-left: 4px solid #007bff;
  padding-left: 16px;
  margin: 20px 0;
  color: #666;
  background: #f8f9fa;
  padding: 16px;
  border-radius: 0 4px 4px 0;
}

.post-content code {
  background: #f1f3f5;
  padding: 2px 6px;
  border-radius: 4px;
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;
  font-size: 0.9em;
}

.post-content pre {
  background: #1e1e1e;
  color: #d4d4d4;
  padding: 20px;
  border-radius: 8px;
  overflow-x: auto;
  margin: 20px 0;
}

.post-content pre code {
  background: none;
  padding: 0;
  color: inherit;
  font-size: 14px;
}

.post-content a {
  color: #007bff;
  text-decoration: none;
}

.post-content a:hover {
  text-decoration: underline;
}

.post-content img {
  max-width: 100%;
  border-radius: 4px;
}

.post-content table {
  width: 100%;
  border-collapse: collapse;
  margin: 20px 0;
}

.post-content th,
.post-content td {
  border: 1px solid #ddd;
  padding: 12px;
  text-align: left;
}

.post-content th {
  background: #f8f9fa;
  font-weight: 600;
}

.post-content tr:nth-child(even) {
  background: #f8f9fa;
}

.post-content hr {
  border: none;
  border-top: 1px solid #eee;
  margin: 30px 0;
}

/* Footer */
.site-footer {
  background: #fff;
  border-top: 1px solid #e8e8e8;
  padding: 20px 0;
  text-align: center;
  color: #999;
  font-size: 14px;
}

/* Responsive */
@media (max-width: 600px) {
  .site-header .container {
    flex-direction: column;
    gap: 10px;
  }
  
  .post {
    padding: 25px;
  }
  
  .post-header .post-title {
    font-size: 24px;
  }
}
`;

export function createNewSite(siteName: string, targetDir?: string): void {
  const baseDir = targetDir || process.cwd();
  const siteDir = path.join(baseDir, siteName);

  if (fs.existsSync(siteDir)) {
    console.error(`Error: Directory "${siteName}" already exists.`);
    process.exit(1);
  }

  console.log(`Creating new site: ${siteName}`);

  ensureDir(siteDir);
  createConfig(siteDir);
  createContent(siteDir);
  createDefaultTheme(siteDir);
  createStaticFiles(siteDir);
  createLayouts(siteDir);

  console.log(`\n✓ Site created successfully at: ${siteDir}`);
  console.log(`\nNext steps:`);
  console.log(`  cd ${siteName}`);
  console.log(`  mysite serve`);
}

function createConfig(siteDir: string): void {
  const configPath = path.join(siteDir, 'config.yaml');
  const content = dump(DEFAULT_CONFIG, { indent: 2 });
  writeFile(configPath, content);
  console.log('  ✓ config.yaml');
}

function createContent(siteDir: string): void {
  const postsDir = path.join(siteDir, 'content', 'posts');
  ensureDir(postsDir);

  const postPath = path.join(postsDir, 'welcome.md');
  writeFile(postPath, DEFAULT_POST);
  console.log('  ✓ content/posts/welcome.md');

  const aboutDir = path.join(siteDir, 'content', 'about');
  ensureDir(aboutDir);

  const aboutPath = path.join(aboutDir, 'index.md');
  writeFile(aboutPath, ABOUT_PAGE);
  console.log('  ✓ content/about/index.md');
}

function createDefaultTheme(siteDir: string): void {
  const themeDir = path.join(siteDir, 'themes', 'default');
  const layoutsDir = path.join(themeDir, 'layouts');

  ensureDir(path.join(layoutsDir, '_default'));
  ensureDir(path.join(layoutsDir, 'partials'));

  const staticDir = path.join(themeDir, 'static', 'css');
  ensureDir(staticDir);

  writeFile(path.join(layoutsDir, '_default', 'single.html'), SINGLE_TEMPLATE);
  writeFile(path.join(layoutsDir, '_default', 'list.html'), LIST_TEMPLATE);
  writeFile(path.join(layoutsDir, 'partials', 'header.html'), HEADER_PARTIAL);
  writeFile(path.join(layoutsDir, 'partials', 'footer.html'), FOOTER_PARTIAL);
  writeFile(path.join(layoutsDir, 'partials', 'head.html'), HEAD_PARTIAL);
  writeFile(path.join(staticDir, 'style.css'), DEFAULT_CSS);

  console.log('  ✓ themes/default/');
}

function createStaticFiles(siteDir: string): void {
  const staticDir = path.join(siteDir, 'static');
  ensureDir(staticDir);
  console.log('  ✓ static/ (empty)');
}

function createLayouts(siteDir: string): void {
  const layoutsDir = path.join(siteDir, 'layouts');
  ensureDir(layoutsDir);
  console.log('  ✓ layouts/ (empty - override theme here)');
}

export function createNewPost(siteDir: string, title: string): void {
  const postsDir = path.join(siteDir, 'content', 'posts');
  ensureDir(postsDir);

  const slug = slugify(title);
  const date = new Date();
  const dateStr = date.toISOString().split('T')[0];
  const fileName = `${dateStr}-${slug}.md`;
  const filePath = path.join(postsDir, fileName);

  const frontmatter = {
    title: title,
    date: dateStr,
    tags: [],
    draft: true
  };

  const yamlStr = dump(frontmatter, { indent: 2 });
  const content = `---\n${yamlStr}---\n\n# ${title}\n\n在这里开始写作...\n`;

  writeFile(filePath, content);
  console.log(`✓ Created new post: content/posts/${fileName}`);
}
