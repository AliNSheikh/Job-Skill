import http from 'node:http';
import { createApp } from './app.js';

const port = Number(process.env.PORT) || 8787;
http.createServer(createApp()).listen(port, () => {
  console.log(`Job Apply GPT backend listening on http://localhost:${port}`);
});
