export interface SiteConfig {
  title: string;
  description: string;
  baseURL: string;
  theme: string;
  permalink: string;
  port: number;
  language: string;
  author: string;
  [key: string]: any;
}

export interface Post {
  slug: string;
  title: string;
  date: Date;
  content: string;
  html: string;
  excerpt: string;
  frontmatter: Record<string, any>;
  filePath: string;
  url: string;
  tags: string[];
  categories: string[];
}

export interface BuildManifest {
  files: Record<string, FileInfo>;
  dependencies: Record<string, string[]>;
  lastBuild: number;
}

export interface FileInfo {
  path: string;
  hash: string;
  mtime: number;
}

export interface PostView {
  slug: string;
  title: string;
  date: string;
  content: string;
  html: string;
  excerpt: string;
  frontmatter: Record<string, any>;
  filePath: string;
  url: string;
  tags: string[];
  categories: string[];
  [key: string]: any;
}

export interface PageData {
  site: SiteConfig;
  page: {
    title: string;
    content: string;
    date?: string;
    url: string;
    [key: string]: any;
  };
  posts?: PostView[];
  [key: string]: any;
}

export interface MarkdownBlock {
  type: string;
  content: string;
  level?: number;
  lang?: string;
  cells?: string[][];
  align?: string[];
  items?: MarkdownBlock[];
}

export interface TemplateToken {
  type: string;
  value: string;
  content?: string;
  innerTokens?: TemplateToken[];
}

export interface TemplateEngineOptions {
  partialsDir?: string | string[];
  cache?: boolean;
}

export interface MarkdownParserOptions {
  highlight?: boolean;
}
