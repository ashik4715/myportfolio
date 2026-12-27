// Runs the outreach API on this computer only. Start it with: npm run outreach
// With --app (npm run outreach:app) it also starts the website, and stops with it.
import { spawn } from 'node:child_process';
import http from 'node:http';
import { handle } from './api.mjs';

const PORT = 8787;

http.createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const response = await handle(
    new Request(`http://127.0.0.1:${PORT}${req.url}`, {
      method: req.method,
      headers: req.headers,
      body: chunks.length ? Buffer.concat(chunks) : undefined,
    }),
    { hosted: false }
  );
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}).listen(PORT, '127.0.0.1', () => console.log(`Outreach API on http://127.0.0.1:${PORT}`));

if (process.argv.includes('--app')) {
  spawn('npm', ['start'], { stdio: 'inherit' }).on('exit', (code) => process.exit(code ?? 0));
}
