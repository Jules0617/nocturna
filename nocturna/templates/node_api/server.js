// {{TITLE}} — API Node.js générée par Nocturna 🌙 (aucune dépendance)
const http = require('http');

const DB = [];
let nextId = 1;

const server = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json');
  const url = new URL(req.url, 'http://localhost');
  const id = Number(url.pathname.split('/').pop());

  if (req.url === '/health') {
    res.end(JSON.stringify({ status: 'ok', app: '{{TITLE}}' }));
  } else if (url.pathname === '/api/items' && req.method === 'GET') {
    res.end(JSON.stringify(DB));
  } else if (url.pathname === '/api/items' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const item = { id: nextId++, ...JSON.parse(body || '{}') };
      DB.push(item);
      res.statusCode = 201;
      res.end(JSON.stringify(item));
    });
  } else if (url.pathname.startsWith('/api/items/') && req.method === 'GET') {
    const item = DB.find((i) => i.id === id);
    if (!item) { res.statusCode = 404; res.end(JSON.stringify({ error: 'not found' })); }
    else res.end(JSON.stringify(item));
  } else {
    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'route inconnue' }));
  }
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`{{TITLE}} démarré sur http://localhost:${PORT}`));
