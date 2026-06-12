import hljs from 'highlight.js';
import { MarkdownParserOptions, MarkdownBlock } from './types';

export class MarkdownParser {
  private options: MarkdownParserOptions;

  constructor(options: MarkdownParserOptions = {}) {
    this.options = {
      highlight: true,
      ...options
    };
  }

  parse(markdown: string): string {
    const lines = markdown.replace(/\r\n/g, '\n').split('\n');
    const blocks = this.parseBlocks(lines);
    return this.renderBlocks(blocks);
  }

  private parseBlocks(lines: string[]): MarkdownBlock[] {
    const blocks: MarkdownBlock[] = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      if (this.isBlank(line)) {
        i++;
        continue;
      }

      if (this.isHeading(line)) {
        blocks.push(this.parseHeading(line));
        i++;
        continue;
      }

      if (this.isCodeBlock(line)) {
        const { block, endIndex } = this.parseCodeBlock(lines, i);
        blocks.push(block);
        i = endIndex + 1;
        continue;
      }

      if (this.isHr(line)) {
        blocks.push({ type: 'hr', content: '' });
        i++;
        continue;
      }

      if (this.isTable(lines, i)) {
        const { block, endIndex } = this.parseTable(lines, i);
        blocks.push(block);
        i = endIndex + 1;
        continue;
      }

      if (this.isBlockquote(line)) {
        const { block, endIndex } = this.parseBlockquote(lines, i);
        blocks.push(block);
        i = endIndex + 1;
        continue;
      }

      if (this.isList(line)) {
        const { block, endIndex } = this.parseList(lines, i);
        blocks.push(block);
        i = endIndex + 1;
        continue;
      }

      const { block, endIndex } = this.parseParagraph(lines, i);
      blocks.push(block);
      i = endIndex + 1;
    }

    return blocks;
  }

  private isBlank(line: string): boolean {
    return line.trim() === '';
  }

  private isHeading(line: string): boolean {
    return /^#{1,6}\s+/.test(line);
  }

  private parseHeading(line: string): MarkdownBlock {
    const match = line.match(/^(#{1,6})\s+(.*)$/);
    if (!match) return { type: 'paragraph', content: line };

    return {
      type: 'heading',
      level: match[1].length,
      content: match[2].trim()
    };
  }

  private isCodeBlock(line: string): boolean {
    return /^```/.test(line.trim());
  }

  private parseCodeBlock(lines: string[], startIndex: number): { block: MarkdownBlock; endIndex: number } {
    const firstLine = lines[startIndex].trim();
    const langMatch = firstLine.match(/^```(\w*)/);
    const lang = langMatch ? langMatch[1] : '';

    let content = '';
    let i = startIndex + 1;

    while (i < lines.length) {
      if (/^```\s*$/.test(lines[i].trim())) {
        break;
      }
      content += (content ? '\n' : '') + lines[i];
      i++;
    }

    return {
      block: {
        type: 'code_block',
        lang: lang || undefined,
        content: content
      },
      endIndex: i
    };
  }

  private isHr(line: string): boolean {
    return /^\s*([-*_])\s*\1\s*\1[\s\S]*$/.test(line) && /^[\s\-*_]+$/.test(line);
  }

  private isTable(lines: string[], index: number): boolean {
    if (index + 1 >= lines.length) return false;

    const line1 = lines[index];
    const line2 = lines[index + 1];

    if (!line1.includes('|') || !line2.includes('|')) return false;
    if (!/^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?\s*$/.test(line2)) return false;

    return true;
  }

  private parseTable(lines: string[], startIndex: number): { block: MarkdownBlock; endIndex: number } {
    const headerRow = this.parseTableRow(lines[startIndex]);
    const alignRow = lines[startIndex + 1];
    const align = this.parseTableAlign(alignRow);

    const cells: string[][] = [headerRow];
    let i = startIndex + 2;

    while (i < lines.length && lines[i].includes('|') && !this.isBlank(lines[i])) {
      cells.push(this.parseTableRow(lines[i]));
      i++;
    }

    return {
      block: {
        type: 'table',
        content: '',
        cells,
        align
      },
      endIndex: i - 1
    };
  }

  private parseTableRow(line: string): string[] {
    let trimmed = line.trim();
    if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
    if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
    return trimmed.split('|').map(cell => cell.trim());
  }

  private parseTableAlign(line: string): string[] {
    let trimmed = line.trim();
    if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
    if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);

    return trimmed.split('|').map(cell => {
      const c = cell.trim();
      if (c.startsWith(':') && c.endsWith(':')) return 'center';
      if (c.endsWith(':')) return 'right';
      return 'left';
    });
  }

  private isBlockquote(line: string): boolean {
    return /^\s*>\s?/.test(line);
  }

  private parseBlockquote(lines: string[], startIndex: number): { block: MarkdownBlock; endIndex: number } {
    const contentLines: string[] = [];
    let i = startIndex;

    while (i < lines.length) {
      const line = lines[i];

      if (this.isBlank(line)) {
        if (i + 1 < lines.length && this.isBlockquote(lines[i + 1])) {
          contentLines.push('');
          i++;
          continue;
        }
        break;
      }

      if (this.isBlockquote(line)) {
        contentLines.push(line.replace(/^\s*>\s?/, ''));
        i++;
      } else {
        break;
      }
    }

    const innerParser = new MarkdownParser(this.options);
    const content = innerParser.parse(contentLines.join('\n'));

    return {
      block: {
        type: 'blockquote',
        content
      },
      endIndex: i - 1
    };
  }

  private isList(line: string): boolean {
    return this.isUlListItem(line) || this.isOlListItem(line);
  }

  private isUlListItem(line: string): boolean {
    return /^\s*[-*+]\s+/.test(line);
  }

  private isOlListItem(line: string): boolean {
    return /^\s*\d+\.\s+/.test(line);
  }

  private parseList(lines: string[], startIndex: number): { block: MarkdownBlock; endIndex: number } {
    const isOrdered = this.isOlListItem(lines[startIndex]);
    const items: MarkdownBlock[] = [];
    let i = startIndex;

    while (i < lines.length) {
      if (this.isBlank(lines[i])) {
        if (i + 1 < lines.length && this.isList(lines[i + 1])) {
          i++;
          continue;
        }
        break;
      }

      const isItem = isOrdered
        ? this.isOlListItem(lines[i])
        : this.isUlListItem(lines[i]);

      if (!isItem && !/^\s+/.test(lines[i])) {
        break;
      }

      const { item, endIndex } = this.parseListItem(lines, i, isOrdered);
      items.push(item);
      i = endIndex + 1;
    }

    return {
      block: {
        type: isOrdered ? 'ol_list' : 'ul_list',
        content: '',
        items
      },
      endIndex: i - 1
    };
  }

  private parseListItem(lines: string[], startIndex: number, isOrdered: boolean): { item: MarkdownBlock; endIndex: number } {
    const firstLine = lines[startIndex];
    const indentMatch = firstLine.match(/^(\s*)/);
    const baseIndent = indentMatch ? indentMatch[1].length : 0;

    let content = firstLine.replace(/^\s*([-*+]|\d+\.)\s+/, '');
    let i = startIndex + 1;

    while (i < lines.length) {
      const line = lines[i];

      if (this.isBlank(line)) {
        if (i + 1 < lines.length && /^\s+/.test(lines[i + 1])) {
          content += '\n';
          i++;
          continue;
        }
        break;
      }

      const lineIndentMatch = line.match(/^(\s*)/);
      const lineIndent = lineIndentMatch ? lineIndentMatch[1].length : 0;

      if (lineIndent > baseIndent) {
        content += '\n' + line.slice(baseIndent);
        i++;
      } else if (this.isList(line) && lineIndent === baseIndent) {
        break;
      } else if (!this.isBlank(line) && lineIndent <= baseIndent && !this.isList(line)) {
        break;
      } else {
        break;
      }
    }

    let nestedList: MarkdownBlock | null = null;
    const contentLines = content.split('\n');
    const listStartIdx = contentLines.findIndex(l => this.isList(l));

    if (listStartIdx > 0 || (listStartIdx === 0 && contentLines.length > 1)) {
      const nestedIdx = contentLines.findIndex((l, idx) => idx > 0 && this.isList(l));
      if (nestedIdx > 0) {
        const beforeList = contentLines.slice(0, nestedIdx).join('\n');
        const afterList = contentLines.slice(nestedIdx).join('\n');
        const nestedResult = this.parseList(afterList.split('\n'), 0);
        nestedList = nestedResult.block;
        content = beforeList;
      }
    }

    const inlineContent = this.parseInline(content.trim());

    return {
      item: {
        type: 'list_item',
        content: inlineContent,
        items: nestedList ? [nestedList] : undefined
      },
      endIndex: i - 1
    };
  }

  private parseParagraph(lines: string[], startIndex: number): { block: MarkdownBlock; endIndex: number } {
    let content = lines[startIndex];
    let i = startIndex + 1;

    while (i < lines.length) {
      if (this.isBlank(lines[i])) break;
      if (this.isHeading(lines[i])) break;
      if (this.isCodeBlock(lines[i])) break;
      if (this.isList(lines[i])) break;
      if (this.isBlockquote(lines[i])) break;
      if (this.isHr(lines[i])) break;
      if (this.isTable(lines, i)) break;

      content += '\n' + lines[i];
      i++;
    }

    return {
      block: {
        type: 'paragraph',
        content: this.parseInline(content)
      },
      endIndex: i - 1
    };
  }

  private parseInline(text: string): string {
    let result = text;
    result = this.escapeHtml(result);
    result = this.parseCodeInline(result);
    result = this.parseImages(result);
    result = this.parseLinks(result);
    result = this.parseBoldItalic(result);
    result = this.parseStrikethrough(result);
    return result;
  }

  private parseBoldItalic(text: string): string {
    let result = text;
    result = result.replace(/\*\*\*([\s\S]*?)\*\*\*/g, (_, content) => {
      return '<strong><em>' + this.parseItalicOnly(content, '*') + '</em></strong>';
    });
    result = result.replace(/___([\s\S]*?)___/g, (_, content) => {
      return '<strong><em>' + this.parseItalicOnly(content, '_') + '</em></strong>';
    });
    result = result.replace(/\*\*([\s\S]*?)\*\*/g, (_, content) => {
      return '<strong>' + this.parseItalicOnly(content, '*') + '</strong>';
    });
    result = result.replace(/__([\s\S]*?)__/g, (_, content) => {
      return '<strong>' + this.parseItalicOnly(content, '_') + '</strong>';
    });
    result = this.parseItalicOnly(result, '*');
    result = this.parseItalicOnly(result, '_');
    return result;
  }

  private parseItalicOnly(text: string, delim: string): string {
    if (delim === '*') {
      return text.replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, '$1<em>$2</em>');
    } else {
      return text.replace(/(^|[^_])_([^_\n]+?)_(?!_)/g, '$1<em>$2</em>');
    }
  }

  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private parseCodeInline(text: string): string {
    return text.replace(/`([^`]+)`/g, (_, code: string) => {
      return `<code>${code}</code>`;
    });
  }

  private parseImages(text: string): string {
    return text.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt: string, src: string) => {
      return `<img src="${src}" alt="${alt}" />`;
    });
  }

  private parseLinks(text: string): string {
    return text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, linkText: string, url: string) => {
      return `<a href="${url}">${linkText}</a>`;
    });
  }

  private parseStrikethrough(text: string): string {
    return text.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  }

  private renderBlocks(blocks: MarkdownBlock[]): string {
    return blocks.map(block => this.renderBlock(block)).join('\n');
  }

  private renderBlock(block: MarkdownBlock): string {
    switch (block.type) {
      case 'heading':
        return `<h${block.level}>${block.content}</h${block.level}>`;
      case 'paragraph':
        return `<p>${block.content}</p>`;
      case 'code_block':
        return this.renderCodeBlock(block);
      case 'blockquote':
        return `<blockquote>\n${block.content}\n</blockquote>`;
      case 'hr':
        return '<hr />';
      case 'table':
        return this.renderTable(block);
      case 'ul_list':
        return this.renderList(block, 'ul');
      case 'ol_list':
        return this.renderList(block, 'ol');
      case 'list_item':
        return this.renderListItem(block);
      default:
        return block.content;
    }
  }

  private renderCodeBlock(block: MarkdownBlock): string {
    let code = block.content;

    if (this.options.highlight && block.lang) {
      try {
        const highlighted = hljs.highlight(code, { language: block.lang });
        code = highlighted.value;
      } catch (e) {
        // 如果语言不支持，使用纯文本
      }
    }

    const langClass = block.lang ? ` class="language-${block.lang}"` : '';
    return `<pre><code${langClass}>${code}\n</code></pre>`;
  }

  private renderTable(block: MarkdownBlock): string {
    if (!block.cells || block.cells.length < 2) return '';

    const [header, ...rows] = block.cells;
    const align = block.align || [];

    const headerHtml = header.map((cell, i) => {
      const alignAttr = align[i] ? ` style="text-align:${align[i]}"` : '';
      return `<th${alignAttr}>${this.parseInline(cell)}</th>`;
    }).join('');

    const rowsHtml = rows.map(row => {
      const cellsHtml = row.map((cell, i) => {
        const alignAttr = align[i] ? ` style="text-align:${align[i]}"` : '';
        return `<td${alignAttr}>${this.parseInline(cell)}</td>`;
      }).join('');
      return `<tr>${cellsHtml}</tr>`;
    }).join('');

    return `<table>\n<thead>\n<tr>${headerHtml}</tr>\n</thead>\n<tbody>\n${rowsHtml}\n</tbody>\n</table>`;
  }

  private renderList(block: MarkdownBlock, tag: string): string {
    if (!block.items || block.items.length === 0) return '';

    const itemsHtml = block.items.map(item => this.renderBlock(item)).join('\n');
    return `<${tag}>\n${itemsHtml}\n</${tag}>`;
  }

  private renderListItem(block: MarkdownBlock): string {
    let content = block.content;

    if (block.items && block.items.length > 0) {
      content += '\n' + block.items.map(item => this.renderBlock(item)).join('\n');
    }

    return `<li>${content}</li>`;
  }
}

export function parseMarkdown(markdown: string, options?: MarkdownParserOptions): string {
  const parser = new MarkdownParser(options);
  return parser.parse(markdown);
}
