/**
 * Server-Sent Events hub. Browsers keep one connection open to /api/events and
 * get a small "change" message whenever data changes, then re-fetch what they show.
 * Topics: menu, settings, orders, calls.
 */
const clients = new Set();

export function sseHandler(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 3000\n\n');
  clients.add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
  req.on('close', () => {
    clearInterval(ping);
    clients.delete(res);
  });
}

export function publish(topic) {
  const message = `event: change\ndata: ${JSON.stringify({ topic })}\n\n`;
  for (const client of clients) client.write(message);
}

export function closeAllClients() {
  for (const client of clients) client.end();
  clients.clear();
}
