import { Router, type Request, type Response } from 'express';
import {
  GUIDANCE_BOOK_CHAPTERS,
  GUIDANCE_BOOK_META,
  type GuidanceModuleChapter,
} from '@revotek/shared';
import { requireAuth } from '../../middleware/auth.js';
import { NotFoundError } from '../../shared/errors/app-error.js';
import { sendSuccess } from '../../shared/http/response.js';
import { renderGuidanceBookPdf } from './guidance-pdf.js';

function filterChapters(moduleId?: string, query?: string): GuidanceModuleChapter[] {
  let chapters = GUIDANCE_BOOK_CHAPTERS;

  if (moduleId && moduleId !== 'all') {
    const normalized = moduleId.trim().toLowerCase();
    chapters = chapters.filter((c) => c.id === normalized);
  }

  const q = query?.trim().toLowerCase();
  if (q) {
    chapters = chapters.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.tagline.toLowerCase().includes(q) ||
        c.overview.toLowerCase().includes(q) ||
        c.connections.some(
          (conn) =>
            conn.targetModuleTitle.toLowerCase().includes(q) ||
            conn.details.toLowerCase().includes(q),
        ) ||
        c.screens.some((s) => s.label.toLowerCase().includes(q) || s.path.toLowerCase().includes(q)),
    );
  }

  return chapters;
}

export function createGuidanceRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/chapters', (req: Request, res: Response) => {
    const moduleId = typeof req.query.moduleId === 'string' ? req.query.moduleId : undefined;
    const query = typeof req.query.q === 'string' ? req.query.q : undefined;
    const chapters = filterChapters(moduleId, query);

    sendSuccess(req, res, {
      book: GUIDANCE_BOOK_META,
      chapters,
    });
  });

  router.get('/download/pdf', async (req: Request, res: Response, next) => {
    try {
      const moduleId = typeof req.query.moduleId === 'string' ? req.query.moduleId : 'all';
      const chapters = filterChapters(moduleId);

      if (chapters.length === 0) {
        throw new NotFoundError('Requested guidance module chapter was not found.');
      }

      const buffer = await renderGuidanceBookPdf(chapters);
      const filename =
        chapters.length === 1
          ? `Revotek-ERP-Guide-${chapters[0]!.shortLabel.replace(/[^a-z0-9]+/gi, '-')}.pdf`
          : 'Revotek-ERP-Complete-Reference-Book.pdf';

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Length', String(buffer.length));
      res.status(200).send(buffer);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
