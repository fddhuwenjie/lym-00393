import * as fs from 'fs';
import * as path from 'path';
import { TemplateEngineOptions, TemplateToken } from './types';

export class TemplateEngine {
  private options: TemplateEngineOptions;
  private cache: Map<string, string>;
  private partialCache: Map<string, string>;

  constructor(options: TemplateEngineOptions = {}) {
    this.options = {
      cache: false,
      ...options
    };
    this.cache = new Map();
    this.partialCache = new Map();
  }

  render(template: string, data: Record<string, any>): string {
    const tokens = this.parse(template);
    return this.renderTokens(tokens, data);
  }

  renderFile(filePath: string, data: Record<string, any>): string {
    if (this.options.cache && this.cache.has(filePath)) {
      return this.render(this.cache.get(filePath)!, data);
    }

    const template = fs.readFileSync(filePath, 'utf-8');
    if (this.options.cache) {
      this.cache.set(filePath, template);
    }
    return this.render(template, data);
  }

  private parse(template: string): TemplateToken[] {
    const tokens: TemplateToken[] = [];
    let i = 0;
    const len = template.length;

    while (i < len) {
      const openIndex = template.indexOf('{{', i);
      if (openIndex === -1) {
        tokens.push({
          type: 'text',
          value: template.slice(i)
        });
        break;
      }

      if (openIndex > i) {
        tokens.push({
          type: 'text',
          value: template.slice(i, openIndex)
        });
      }

      i = openIndex + 2;
      let type = 'var';
      let tagStart = i;

      if (template[i] === '{') {
        type = 'var_raw';
        tagStart = i + 1;
      } else if (template[i] === '#') {
        type = 'section_open';
        tagStart = i + 1;
      } else if (template[i] === '^') {
        type = 'inverted_open';
        tagStart = i + 1;
      } else if (template[i] === '/') {
        type = 'section_close';
        tagStart = i + 1;
      } else if (template[i] === '>') {
        type = 'partial';
        tagStart = i + 1;
      } else if (template[i] === '!') {
        type = 'comment';
        tagStart = i + 1;
      }

      const closeStr = type === 'var_raw' ? '}}}' : '}}';
      const closeIndex = template.indexOf(closeStr, tagStart);

      if (closeIndex === -1) {
        tokens.push({
          type: 'text',
          value: template.slice(openIndex)
        });
        break;
      }

      const name = template.slice(tagStart, closeIndex).trim();
      tokens.push({ type, value: name });
      i = closeIndex + closeStr.length;
    }

    return this.processSections(tokens);
  }

  private processSections(tokens: TemplateToken[]): TemplateToken[] {
    const result: TemplateToken[] = [];
    const stack: { name: string; tokens: TemplateToken[] }[] = [];

    for (const token of tokens) {
      if (token.type === 'section_open' || token.type === 'inverted_open') {
        stack.push({ name: token.value, tokens: [token] });
      } else if (token.type === 'section_close') {
        const section = stack.pop();
        if (section) {
          const sectionToken = section.tokens[0];
          const innerTokens = section.tokens.slice(1);
          sectionToken.content = this.renderTokens(innerTokens, {});
          sectionToken.innerTokens = innerTokens;

          if (stack.length > 0) {
            stack[stack.length - 1].tokens.push(sectionToken);
          } else {
            result.push(sectionToken);
          }
        }
      } else {
        if (stack.length > 0) {
          stack[stack.length - 1].tokens.push(token);
        } else {
          result.push(token);
        }
      }
    }

    return result;
  }

  private renderTokens(tokens: TemplateToken[], data: Record<string, any>): string {
    let result = '';

    for (const token of tokens) {
      switch (token.type) {
        case 'text':
          result += token.value;
          break;
        case 'var':
          result += this.escapeHtml(this.getValue(data, token.value));
          break;
        case 'var_raw':
          result += this.getValue(data, token.value);
          break;
        case 'section_open':
          result += this.renderSection(token, data, false);
          break;
        case 'inverted_open':
          result += this.renderSection(token, data, true);
          break;
        case 'partial':
          result += this.renderPartial(token.value, data);
          break;
        case 'comment':
          break;
      }
    }

    return result;
  }

  private renderSection(token: TemplateToken, data: Record<string, any>, inverted: boolean): string {
    const value = this.getValue(data, token.value);
    const innerTokens = token.innerTokens || [];

    if (inverted) {
      if (this.isFalsy(value)) {
        return this.renderTokens(innerTokens, data);
      }
      return '';
    }

    if (this.isFalsy(value)) {
      return '';
    }

    if (Array.isArray(value)) {
      return value.map(item => {
        const itemData = typeof item === 'object' && item !== null
          ? { ...data, ...item, '.': item }
          : { ...data, '.': item };
        return this.renderTokens(innerTokens, itemData);
      }).join('');
    }

    if (typeof value === 'object' && value !== null) {
      return this.renderTokens(innerTokens, { ...data, ...value, '.': value });
    }

    if (typeof value === 'function') {
      const sectionContent = token.content || '';
      const rendered = value.call(data, sectionContent, (text: string) => this.render(text, data));
      return String(rendered);
    }

    return this.renderTokens(innerTokens, { ...data, '.': value });
  }

  private renderPartial(name: string, data: Record<string, any>): string {
    const partialTemplate = this.getPartial(name);
    if (!partialTemplate) return '';
    return this.render(partialTemplate, data);
  }

  private getPartial(name: string): string | null {
    if (this.options.cache && this.partialCache.has(name)) {
      return this.partialCache.get(name)!;
    }

    const dirs = this.options.partialsDir
      ? (Array.isArray(this.options.partialsDir) ? this.options.partialsDir : [this.options.partialsDir])
      : [];

    for (const dir of dirs) {
      const filePath = path.join(dir, `${name}.html`);
      if (fs.existsSync(filePath)) {
        const content = fs.readFileSync(filePath, 'utf-8');
        if (this.options.cache) {
          this.partialCache.set(name, content);
        }
        return content;
      }
    }

    return null;
  }

  private getValue(data: Record<string, any>, key: string): any {
    if (key === '.') {
      if ('.' in data) return data['.'];
      return data;
    }

    const parts = key.split('.');
    let value: any = data;

    for (const part of parts) {
      if (value == null) return '';
      value = value[part];
    }

    if (value == null) return '';
    return value;
  }

  private isFalsy(value: any): boolean {
    if (value == null) return true;
    if (value === false) return true;
    if (Array.isArray(value) && value.length === 0) return true;
    if (typeof value === 'object' && Object.keys(value).length === 0 && !(value instanceof Date)) return true;
    return false;
  }

  private escapeHtml(value: any): string {
    if (value == null) return '';
    const str = String(value);
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  clearCache(): void {
    this.cache.clear();
    this.partialCache.clear();
  }
}

export function renderTemplate(template: string, data: Record<string, any>, options?: TemplateEngineOptions): string {
  const engine = new TemplateEngine(options);
  return engine.render(template, data);
}
