import type { RequestHandler } from 'express';
import path from 'node:path';
import { promises as fs } from 'node:fs';

export function isMediaPath(url: string) {
  return /^\/(?:uploads|api\/(?:media|video))\//.test(url);
}

/** Express/send implements suffix/open ranges, HEAD, validators, backpressure and abort cleanup. */
export function createMediaStream(uploadsDir: string, restore: (filename: string) => Promise<boolean>, contentType: (filename: string) => string): RequestHandler {
  const root = path.resolve(uploadsDir);
  return async (req, res) => {
    const filename = path.basename(String(req.params.filename));
    if (!filename || filename.startsWith('.')) return void res.sendStatus(404);
    const location = path.join(root, filename);
    try {
      if (!await fs.stat(location).then(s => s.isFile()).catch(() => false)) {
        if (!await restore(filename)) return void res.sendStatus(404);
      }
      res.type(contentType(filename));
      res.removeHeader('Pragma'); res.removeHeader('Expires');
      res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
      res.sendFile(location, { acceptRanges: true, cacheControl: false, lastModified: true }, error => {
        if (!error || req.destroyed || res.destroyed) return;
        if (res.headersSent) return void res.destroy(error);
        const status = Number((error as any).status) || 500;
        res.status(status).end();
      });
    } catch (error) {
      if (!res.headersSent && !res.destroyed) res.status(500).send('Media could not be restored');
    }
  };
}
