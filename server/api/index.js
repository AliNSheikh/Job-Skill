// Vercel entry point. vercel.json rewrites every path here.
import { createApp } from '../src/app.js';

const handle = createApp();
export default function handler(req, res) {
  return handle(req, res);
}
