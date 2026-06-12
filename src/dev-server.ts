import * as http from 'http';
import * as fs from 'fs';
import * as path from 'path';
import { WebSocketServer, WebSocket } from 'ws';
import { SiteBuilder } from './builder';
import { dirExists, fileExists } from './utils';

const WEBSOCKET_SCRIPT = `
<script>
(function() {
  var protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  var wsUrl = protocol + '//' + location.host + '/ws';
  var socket = new WebSocket(wsUrl);
  
  socket.onmessage = function(event) {
    if (event.data === 'reload') {
      location.reload();
    }
  };
  
  socket.onclose = function() {
    console.log('Dev server connection lost. Reconnecting...');
    setTimeout(function() {
      location.reload();
    }, 1000);
  };
})();
</script>
`;

export class DevServer {
  private siteDir: string;
  private port: number;
  private builder: SiteBuilder;
  private server: http.Server | null = null;
  private wss: WebSocketServer | null = null;
  private watchers: fs.FSWatcher[] = [];
  private isBuilding = false;
  private pendingRebuild = false;

  constructor(siteDir: string, port?: number) {
    this.siteDir = siteDir;
    this.builder = new SiteBuilder(siteDir);
    this.port = port || this.builder.getConfig().port || 1313;
  }

  start(): void {
    console.log('Starting development server...');
    this.builder.build();
    this.createHTTPServer();
    this.createWebSocketServer();
    this.setupFileWatcher();
    console.log(`Dev server running at http://localhost:${this.port}`);
    console.log('Watching for changes...');
  }

  stop(): void {
    for (const watcher of this.watchers) {
      watcher.close();
    }
    this.watchers = [];

    if (this.wss) {
      this.wss.close();
      this.wss = null;
    }

    if (this.server) {
      this.server.close();
      this.server = null;
    }
  }

  private createHTTPServer(): void {
    this.server = http.createServer((req, res) => {
      this.handleRequest(req, res);
    });

    this.server.listen(this.port, () => {
      console.log(`HTTP server listening on port ${this.port}`);
    });
  }

  private handleRequest(req: http.IncomingMessage, res: http.ServerResponse): void {
    const url = req.url || '/';

    if (url === '/ws') {
      res.writeHead(400);
      res.end('WebSocket endpoint');
      return;
    }

    let filePath = this.decodeUrlPath(url);
    const fullPath = path.join(this.builder.getOutputDir(), filePath);

    if (dirExists(fullPath)) {
      filePath = path.join(filePath, 'index.html');
    }

    const finalPath = path.join(this.builder.getOutputDir(), filePath);

    if (!fileExists(finalPath)) {
      res.writeHead(404, { 'Content-Type': 'text/html' });
      res.end('<h1>404 - Not Found</h1>');
      return;
    }

    const ext = path.extname(finalPath).toLowerCase();
    const contentType = this.getContentType(ext);

    fs.readFile(finalPath, (err, data) => {
      if (err) {
        res.writeHead(500);
        res.end('Internal Server Error');
        return;
      }

      res.writeHead(200, { 'Content-Type': contentType });

      if (ext === '.html' || ext === '.htm') {
        let html = data.toString('utf-8');
        html = this.injectWebSocketScript(html);
        res.end(html);
      } else {
        res.end(data);
      }
    });
  }

  private decodeUrlPath(urlPath: string): string {
    try {
      return decodeURIComponent(urlPath.split('?')[0].split('#')[0]);
    } catch {
      return urlPath.split('?')[0].split('#')[0];
    }
  }

  private getContentType(ext: string): string {
    const types: Record<string, string> = {
      '.html': 'text/html; charset=utf-8',
      '.htm': 'text/html; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.gif': 'image/gif',
      '.svg': 'image/svg+xml',
      '.ico': 'image/x-icon',
      '.woff': 'font/woff',
      '.woff2': 'font/woff2',
      '.ttf': 'font/ttf',
      '.eot': 'application/vnd.ms-fontobject',
      '.txt': 'text/plain; charset=utf-8',
      '.xml': 'application/xml; charset=utf-8'
    };

    return types[ext] || 'application/octet-stream';
  }

  private injectWebSocketScript(html: string): string {
    if (html.includes('</body>')) {
      return html.replace('</body>', WEBSOCKET_SCRIPT + '</body>');
    }
    return html + WEBSOCKET_SCRIPT;
  }

  private createWebSocketServer(): void {
    if (!this.server) return;

    this.wss = new WebSocketServer({
      server: this.server,
      path: '/ws'
    });

    this.wss.on('connection', (ws: WebSocket) => {
      console.log('Browser connected');
      ws.on('close', () => {
        console.log('Browser disconnected');
      });
    });
  }

  private setupFileWatcher(): void {
    const watchDirs = [
      path.join(this.siteDir, 'content'),
      path.join(this.siteDir, 'layouts'),
      path.join(this.siteDir, 'static'),
      path.join(this.siteDir, 'themes')
    ];

    for (const dir of watchDirs) {
      if (!dirExists(dir)) continue;

      const watcher = fs.watch(dir, { recursive: true }, (event, filename) => {
        this.handleFileChange(event, filename || '');
      });
      this.watchers.push(watcher);
    }

    const configPath = path.join(this.siteDir, 'config.yaml');
    if (fileExists(configPath)) {
      const watcher = fs.watch(configPath, () => {
        this.triggerRebuild();
      });
      this.watchers.push(watcher);
    }
  }

  private handleFileChange(event: string, filename: string): void {
    console.log(`File changed: ${filename}`);
    this.triggerRebuild();
  }

  private triggerRebuild(): void {
    if (this.isBuilding) {
      this.pendingRebuild = true;
      return;
    }

    this.isBuilding = true;
    setImmediate(() => {
      this.rebuild();
    });
  }

  private rebuild(): void {
    try {
      console.log('Rebuilding...');
      this.builder.rebuild();
      console.log('Rebuild complete. Reloading browser...');
      this.broadcastReload();
    } catch (e) {
      console.error('Build error:', e);
    } finally {
      this.isBuilding = false;
      if (this.pendingRebuild) {
        this.pendingRebuild = false;
        this.triggerRebuild();
      }
    }
  }

  private broadcastReload(): void {
    if (!this.wss) return;

    this.wss.clients.forEach((client: WebSocket) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send('reload');
      }
    });
  }
}
