import 'dotenv/config';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { spawn, type ChildProcess } from 'child_process';
import { fileURLToPath } from 'url';
import { config } from './config/index.js';
import { loadOperadoras } from './config/companies.js';
import { logger } from './utils/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, '../web');
const logFile = path.resolve(config.paths.logs, 'app.log');

let runningJob: ChildProcess | null = null;
let jobStatus: { running: boolean; startedAt?: string; exitCode?: number | null } = {
  running: false,
};

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => (data += chunk));
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

function serveStatic(urlPath: string, res: http.ServerResponse): void {
  const safe = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(webRoot, safe === '/' ? 'index.html' : safe);

  if (!filePath.startsWith(webRoot)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }

  const ext = path.extname(filePath);
  const types: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json',
  };

  res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
}

function tailLog(maxLines = 80): string {
  if (!fs.existsSync(logFile)) return '';
  const lines = fs.readFileSync(logFile, 'utf-8').split(/\r?\n/);
  return lines.slice(-maxLines).join('\n');
}

function startJob(args: string[]): void {
  if (runningJob) {
    throw new Error('Ja existe um job em execucao');
  }

  jobStatus = { running: true, startedAt: new Date().toISOString(), exitCode: null };

  runningJob = spawn('npm', ['run', 'dev', '--', ...args], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env },
    shell: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  runningJob.stdout?.on('data', (d) => process.stdout.write(d));
  runningJob.stderr?.on('data', (d) => process.stderr.write(d));

  runningJob.on('close', (code) => {
    jobStatus = { running: false, startedAt: jobStatus.startedAt, exitCode: code };
    runningJob = null;
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url || '/', `http://localhost:${config.uiPort}`);

  try {
    if (url.pathname === '/api/operadoras') {
      const ops = loadOperadoras().map((o) => ({
        id: o.id,
        name: o.name,
        unidades: o.unidades.map((u) => ({ id: u.id, match: u.match })),
      }));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ portalUrl: config.portalUrl, operadoras: ops }));
      return;
    }

    if (url.pathname === '/api/status') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ...jobStatus, logTail: tailLog(60) }));
      return;
    }

    if (url.pathname === '/api/run' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)) || '{}');
      const args: string[] = [];
      if (body.company) args.push(`--company=${body.company}`);
      if (body.inicio) args.push(`--inicio=${body.inicio}`);
      if (body.fim) args.push(`--fim=${body.fim}`);
      if (body.tipo) args.push(`--tipo=${body.tipo}`);
      if (body.all) args.push('--all');

      startJob(args);
      res.writeHead(202, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ started: true }));
      return;
    }

    if (url.pathname.startsWith('/api/')) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    serveStatic(url.pathname, res);
  } catch (error) {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }));
  }
});

if (!fs.existsSync(config.paths.logs)) fs.mkdirSync(config.paths.logs, { recursive: true });

server.listen(config.uiPort, () => {
  logger.info(`Painel UI: http://localhost:${config.uiPort}`);
  logger.info('Web Worker orquestra filas; Playwright roda headless no servidor Node.');
});
