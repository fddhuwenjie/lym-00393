import * as path from 'path';
import { loadConfig } from './config';
import { parseFrontmatter } from './frontmatter';
import { MarkdownParser } from './markdown';
import { TemplateEngine } from './template';
import {
  ensureDir,
  dirExists,
  fileExists,
  readFile,
  writeFile,
  walkDir,
  getFileHash,
  getFileMtime,
  slugify,
  formatDate,
  copyDir,
  copyFile
} from './utils';
import { SiteConfig, Post, BuildManifest, PageData } from './types';

export class SiteBuilder {
  private siteDir: string;
  private config: SiteConfig;
  private themeDir: string;
  private defaultLayoutsDir: string;
  private outputDir: string;
  private contentDir: string;
  private staticDir: string;
  private manifestPath: string;
  private manifest: BuildManifest;
  private dependencies: Map<string, Set<string>>;
  private templateEngine: TemplateEngine;
  private markdownParser: MarkdownParser;

  constructor(siteDir: string) {
    this.siteDir = siteDir;
    this.config = loadConfig(siteDir);
    this.themeDir = path.join(siteDir, 'themes', this.config.theme);
    this.defaultLayoutsDir = path.join(this.themeDir, 'layouts');
    this.outputDir = path.join(siteDir, 'dist');
    this.contentDir = path.join(siteDir, 'content');
    this.staticDir = path.join(siteDir, 'static');
    this.manifestPath = path.join(siteDir, '.build', 'manifest.json');
    this.dependencies = new Map();

    const partialsDirs = this.getPartialsDirs();
    this.templateEngine = new TemplateEngine({
      partialsDir: partialsDirs,
      cache: false
    });
    this.markdownParser = new MarkdownParser({ highlight: true });
    this.manifest = this.loadManifest();
  }

  private getPartialsDirs(): string[] {
    const dirs: string[] = [];
    const themePartials = path.join(this.defaultLayoutsDir, 'partials');
    if (dirExists(themePartials)) {
      dirs.push(themePartials);
    }
    const sitePartials = path.join(this.siteDir, 'layouts', 'partials');
    if (dirExists(sitePartials)) {
      dirs.push(sitePartials);
    }
    return dirs;
  }

  private loadManifest(): BuildManifest {
    if (fileExists(this.manifestPath)) {
      try {
        const content = readFile(this.manifestPath);
        return JSON.parse(content) as BuildManifest;
      } catch (e) {
        // 忽略解析错误
      }
    }
    return {
      files: {},
      dependencies: {},
      lastBuild: 0
    };
  }

  private saveManifest(): void {
    ensureDir(path.dirname(this.manifestPath));
    writeFile(this.manifestPath, JSON.stringify(this.manifest, null, 2));
  }

  build(): void {
    console.log('Building site...');
    const startTime = Date.now();

    ensureDir(this.outputDir);
    this.templateEngine.clearCache();

    const posts = this.loadPosts();
    const changedPosts = this.getChangedPosts(posts);
    const templateChanged = this.hasTemplateChanged();
    const aboutChanged = this.hasAboutChanged();
    const staticChanged = this.hasStaticChanged();

    if (changedPosts.length === 0 && !templateChanged && !aboutChanged && !staticChanged) {
      console.log('No changes detected. Skipping build.');
      return;
    }

    const needsRebuildAll = templateChanged;

    if (changedPosts.length > 0 || needsRebuildAll) {
      this.buildPages(posts, needsRebuildAll ? posts : changedPosts);
      this.buildIndex(posts);
    }

    if (aboutChanged || needsRebuildAll) {
      this.buildAboutPage();
    }

    if (staticChanged || needsRebuildAll) {
      this.copyStaticFiles();
    }

    if (templateChanged) {
      this.updateTemplateManifest();
    }

    this.manifest.lastBuild = Date.now();
    this.saveManifest();

    const duration = Date.now() - startTime;
    console.log(`Build complete in ${duration}ms`);
    console.log(`Output: ${this.outputDir}`);
  }

  private loadPosts(): Post[] {
    const postsDir = path.join(this.contentDir, 'posts');
    if (!dirExists(postsDir)) {
      return [];
    }

    const mdFiles = walkDir(postsDir, '.md');
    const posts: Post[] = [];

    for (const filePath of mdFiles) {
      const post = this.loadPost(filePath);
      if (post) {
        posts.push(post);
      }
    }

    posts.sort((a, b) => b.date.getTime() - a.date.getTime());
    return posts;
  }

  private loadPost(filePath: string): Post | null {
    try {
      const content = readFile(filePath);
      const { data, content: markdownContent } = parseFrontmatter(content);

      const fileName = path.basename(filePath, '.md');
      const slug = data.slug || slugify(data.title || fileName);
      const title = data.title || fileName;
      const date = data.date ? new Date(data.date) : new Date(getFileMtime(filePath));
      const html = this.markdownParser.parse(markdownContent);
      const excerpt = data.excerpt || this.extractExcerpt(markdownContent);
      const url = this.generatePostUrl(slug, date);

      return {
        slug,
        title,
        date,
        content: markdownContent,
        html,
        excerpt,
        frontmatter: data,
        filePath,
        url,
        tags: data.tags || [],
        categories: data.categories || []
      };
    } catch (e) {
      console.warn(`Failed to load post: ${filePath}`, e);
      return null;
    }
  }

  private extractExcerpt(markdown: string): string {
    const firstPara = markdown.split('\n\n')[0];
    const text = firstPara.replace(/[#*_`\[\]()!]/g, '').trim();
    return text.length > 200 ? text.slice(0, 200) + '...' : text;
  }

  private generatePostUrl(slug: string, date: Date): string {
    let url = this.config.permalink || '/posts/:slug/';
    url = url.replace(':slug', slug);
    url = url.replace(':year', String(date.getFullYear()));
    url = url.replace(':month', String(date.getMonth() + 1).padStart(2, '0'));
    url = url.replace(':day', String(date.getDate()).padStart(2, '0'));
    return url;
  }

  private getChangedPosts(posts: Post[]): Post[] {
    const changed: Post[] = [];
    for (const post of posts) {
      const fileInfo = this.manifest.files[post.filePath];
      if (!fileInfo) {
        changed.push(post);
        continue;
      }
      const currentHash = getFileHash(post.filePath);
      if (currentHash !== fileInfo.hash) {
        changed.push(post);
      }
    }
    return changed;
  }

  private hasTemplateChanged(): boolean {
    const templateDirs = [
      path.join(this.defaultLayoutsDir),
      path.join(this.siteDir, 'layouts')
    ];

    for (const dir of templateDirs) {
      if (!dirExists(dir)) continue;
      const files = walkDir(dir, '.html');
      for (const file of files) {
        const fileInfo = this.manifest.files[file];
        if (!fileInfo) return true;
        const currentHash = getFileHash(file);
        if (currentHash !== fileInfo.hash) return true;
      }
    }
    return false;
  }

  private hasAboutChanged(): boolean {
    const aboutPath = path.join(this.contentDir, 'about', 'index.md');
    if (!fileExists(aboutPath)) return false;
    const fileInfo = this.manifest.files[aboutPath];
    if (!fileInfo) return true;
    const currentHash = getFileHash(aboutPath);
    return currentHash !== fileInfo.hash;
  }

  private hasStaticChanged(): boolean {
    const staticDirs: string[] = [];
    const themeStatic = path.join(this.themeDir, 'static');
    if (dirExists(themeStatic)) staticDirs.push(themeStatic);
    if (dirExists(this.staticDir)) staticDirs.push(this.staticDir);

    for (const dir of staticDirs) {
      const files = walkDir(dir);
      for (const file of files) {
        const fileInfo = this.manifest.files[file];
        if (!fileInfo) return true;
        const currentHash = getFileHash(file);
        if (currentHash !== fileInfo.hash) return true;
      }
    }
    return false;
  }

  private updateTemplateManifest(): void {
    const templateDirs = [
      path.join(this.defaultLayoutsDir),
      path.join(this.siteDir, 'layouts')
    ];

    for (const dir of templateDirs) {
      if (!dirExists(dir)) continue;
      const files = walkDir(dir, '.html');
      for (const file of files) {
        this.updateFileManifest(file);
      }
    }
  }

  private buildPages(posts: Post[], changedPosts: Post[]): void {
    const singleTemplate = this.getTemplatePath('_default/single.html');
    if (!singleTemplate) {
      console.warn('No single post template found');
      return;
    }

    const allPostsChanged = this.hasTemplateChanged();
    const postsToBuild = allPostsChanged ? posts : changedPosts;

    for (const post of postsToBuild) {
      this.buildPostPage(post, singleTemplate);
      this.updateFileManifest(post.filePath);
    }
  }

  private buildPostPage(post: Post, templatePath: string): void {
    const pageData: PageData = {
      site: this.config,
      page: {
        ...post.frontmatter,
        title: post.title,
        content: post.html,
        date: formatDate(post.date, 'YYYY-MM-DD'),
        url: post.url,
        tags: post.tags,
        categories: post.categories
      },
      post
    };

    const html = this.renderTemplate(templatePath, pageData);
    const outputPath = this.getOutputPath(post.url);
    writeFile(outputPath, html);
    console.log(`  Created: ${post.url}`);

    this.addDependency(outputPath, templatePath);
    this.addDependency(outputPath, post.filePath);
  }

  private buildIndex(posts: Post[]): void {
    const listTemplate = this.getTemplatePath('_default/list.html');
    if (!listTemplate) {
      console.warn('No list template found');
      return;
    }

    const postsForTemplate = posts.map(post => ({
      ...post,
      date: formatDate(post.date, 'YYYY-MM-DD')
    }));

    const pageData: PageData = {
      site: this.config,
      page: {
        title: this.config.title,
        content: '',
        url: '/'
      },
      posts: postsForTemplate
    };

    const html = this.renderTemplate(listTemplate, pageData);
    const outputPath = path.join(this.outputDir, 'index.html');
    writeFile(outputPath, html);
    console.log(`  Created: /index.html`);

    this.addDependency(outputPath, listTemplate);
    for (const post of posts) {
      this.addDependency(outputPath, post.filePath);
    }
  }

  private buildAboutPage(): void {
    const aboutPath = path.join(this.contentDir, 'about', 'index.md');
    if (!fileExists(aboutPath)) return;

    const post = this.loadPost(aboutPath);
    if (!post) return;

    const singleTemplate = this.getTemplatePath('_default/single.html');
    if (!singleTemplate) return;

    const pageData: PageData = {
      site: this.config,
      page: {
        ...post.frontmatter,
        title: post.title,
        content: post.html,
        url: '/about/'
      },
      post
    };

    const html = this.renderTemplate(singleTemplate, pageData);
    const outputPath = path.join(this.outputDir, 'about', 'index.html');
    writeFile(outputPath, html);
    console.log(`  Created: /about/`);
    this.updateFileManifest(aboutPath);
  }

  private getTemplatePath(templateName: string): string | null {
    const siteTemplate = path.join(this.siteDir, 'layouts', templateName);
    if (fileExists(siteTemplate)) {
      return siteTemplate;
    }
    const themeTemplate = path.join(this.defaultLayoutsDir, templateName);
    if (fileExists(themeTemplate)) {
      return themeTemplate;
    }
    return null;
  }

  private renderTemplate(templatePath: string, data: Record<string, any>): string {
    const template = readFile(templatePath);
    const partialsDirs = this.getPartialsDirs();
    const engine = new TemplateEngine({
      partialsDir: partialsDirs,
      cache: false
    });
    return engine.render(template, data);
  }

  private getOutputPath(url: string): string {
    let cleanUrl = url.startsWith('/') ? url.slice(1) : url;
    if (cleanUrl.endsWith('/')) {
      cleanUrl += 'index.html';
    } else if (!cleanUrl.endsWith('.html')) {
      cleanUrl += '/index.html';
    }
    return path.join(this.outputDir, cleanUrl);
  }

  private copyStaticFiles(): void {
    const staticDirs: string[] = [];

    const themeStatic = path.join(this.themeDir, 'static');
    if (dirExists(themeStatic)) {
      staticDirs.push(themeStatic);
    }

    if (dirExists(this.staticDir)) {
      staticDirs.push(this.staticDir);
    }

    for (const dir of staticDirs) {
      const files = walkDir(dir);
      for (const srcFile of files) {
        const relativePath = path.relative(dir, srcFile);
        const destFile = path.join(this.outputDir, relativePath);
        copyFile(srcFile, destFile);
        this.updateFileManifest(srcFile);
      }
    }
  }

  private updateFileManifest(filePath: string): void {
    this.manifest.files[filePath] = {
      path: filePath,
      hash: getFileHash(filePath),
      mtime: getFileMtime(filePath)
    };
  }

  private addDependency(outputFile: string, dependency: string): void {
    if (!this.dependencies.has(outputFile)) {
      this.dependencies.set(outputFile, new Set());
    }
    this.dependencies.get(outputFile)!.add(dependency);
  }

  getConfig(): SiteConfig {
    return this.config;
  }

  getOutputDir(): string {
    return this.outputDir;
  }

  rebuild(): void {
    this.manifest = this.loadManifest();
    this.templateEngine.clearCache();
    this.build();
  }
}
