#!/usr/bin/env node

import { createNewSite, createNewPost } from './new';
import { SiteBuilder } from './builder';
import { DevServer } from './dev-server';

function printHelp(): void {
  console.log(`
mysite - A static site generator

Usage:
  mysite new <site-name>    Create a new site
  mysite build              Build the site
  mysite serve              Start development server
  mysite new-post <title>   Create a new blog post
  mysite help               Show this help message

Options:
  --port <port>             Port for dev server (default: 1313)
  `);
}

function getSiteDir(): string {
  return process.cwd();
}

interface ParsedArgs {
  command: string;
  args: string[];
  options: Record<string, string>;
}

function parseArgs(args: string[]): ParsedArgs {
  const command = args[0] || 'help';
  const positional: string[] = [];
  const options: Record<string, string> = {};

  for (let i = 1; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const value = args[i + 1];
      if (value && !value.startsWith('--')) {
        options[key] = value;
        i++;
      } else {
        options[key] = 'true';
      }
    } else {
      positional.push(arg);
    }
  }

  return { command, args: positional, options };
}

function main(): void {
  const args = process.argv.slice(2);
  const { command, args: positional, options } = parseArgs(args);

  switch (command) {
    case 'new':
      if (positional.length === 0) {
        console.error('Error: Site name required');
        console.log('Usage: mysite new <site-name>');
        process.exit(1);
      }
      createNewSite(positional[0]);
      break;

    case 'build':
      const buildSiteDir = getSiteDir();
      const builder = new SiteBuilder(buildSiteDir);
      builder.build();
      break;

    case 'serve':
    case 'server':
      const port = options.port ? parseInt(options.port, 10) : undefined;
      const serveSiteDir = getSiteDir();
      const server = new DevServer(serveSiteDir, port);
      server.start();
      break;

    case 'new-post':
      if (positional.length === 0) {
        console.error('Error: Post title required');
        console.log('Usage: mysite new-post <title>');
        process.exit(1);
      }
      const postSiteDir = getSiteDir();
      createNewPost(postSiteDir, positional.join(' '));
      break;

    case 'help':
    case '--help':
    case '-h':
      printHelp();
      break;

    default:
      console.error(`Unknown command: ${command}`);
      printHelp();
      process.exit(1);
  }
}

main();
