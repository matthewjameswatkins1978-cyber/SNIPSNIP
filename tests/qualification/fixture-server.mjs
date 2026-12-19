import http from 'node:http';

const GRID_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>SNIPSNIP Calibration Grid</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; height: 100%; overflow: hidden; background: #14171B; }
    .grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      grid-template-rows: 1fr 1fr;
      width: 100vw;
      height: 100vh;
    }
    .q1 { background: #E03131; }
    .q2 { background: #2F9E44; }
    .q3 { background: #1971C2; }
    .q4 { background: #F08C00; }
  </style>
</head>
<body>
  <div class="grid">
    <div class="q1" id="q1"></div>
    <div class="q2" id="q2"></div>
    <div class="q3" id="q3"></div>
    <div class="q4" id="q4"></div>
  </div>
</body>
</html>`;

const LONG_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>SNIPSNIP Long Page Fixture</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html { scroll-behavior: smooth; }
    body { font-family: system-ui, sans-serif; }
    .sticky-header {
      position: sticky;
      top: 0;
      height: 80px;
      width: 100%;
      background: #7048E8;
      color: #FFFFFF;
      display: flex;
      align-items: center;
      padding: 0 24px;
      font-weight: 700;
      z-index: 100;
    }
    .fixed-footer {
      position: fixed;
      bottom: 0;
      left: 0;
      right: 0;
      height: 40px;
      background: #1F2328;
      color: #F7F4EC;
      display: flex;
      align-items: center;
      padding: 0 24px;
      z-index: 100;
    }
    .band {
      height: 880px;
      width: 100%;
      padding: 24px;
      color: #FFFFFF;
      font-size: 24px;
      font-weight: 700;
    }
    .b1 { background: #E03131; }
    .b2 { background: #2F9E44; }
    .b3 { background: #1971C2; }
    .b4 { background: #F08C00; }
  </style>
</head>
<body>
  <header class="sticky-header" id="sticky-hdr">STICKY HEADER</header>
  <section class="band b1">Band 1</section>
  <section class="band b2">Band 2</section>
  <section class="band b3">Band 3</section>
  <section class="band b4">Band 4</section>
  <footer class="fixed-footer" id="fixed-ftr">FIXED FOOTER</footer>
</body>
</html>`;

export function startFixtureServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const path = (req.url || '/').split('?')[0];
      if (path === '/grid.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(GRID_HTML);
        return;
      }
      if (path === '/long.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(LONG_HTML);
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html><body>OK</body></html>');
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}
