import * as yaml from 'js-yaml';

export interface FrontmatterResult {
  data: Record<string, any>;
  content: string;
}

export function parseFrontmatter(markdown: string): FrontmatterResult {
  const result: FrontmatterResult = {
    data: {},
    content: markdown
  };

  if (!markdown.startsWith('---')) {
    return result;
  }

  const endIndex = markdown.indexOf('\n---', 3);
  if (endIndex === -1) {
    return result;
  }

  const yamlContent = markdown.slice(3, endIndex).trim();
  const contentStart = endIndex + 4;

  try {
    const data = yaml.load(yamlContent);
    if (typeof data === 'object' && data !== null) {
      result.data = data as Record<string, any>;
    }
    result.content = markdown.slice(contentStart).trim();
  } catch (e) {
    // YAML 解析失败，返回原始内容
  }

  return result;
}

export function stringifyFrontmatter(data: Record<string, any>, content: string): string {
  const yamlStr = yaml.dump(data, { indent: 2 });
  return `---\n${yamlStr}---\n\n${content}`;
}
