import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import {
  createDmsCategorySchema,
  createDmsDocumentSchema,
  createDmsFolderSchema,
  createDmsShareSchema,
  dmsApprovalActionSchema,
  dmsArchiveSchema,
  dmsBulkZipSchema,
  dmsLegalHoldSchema,
  dmsMoveDocumentSchema,
  dmsRejectActionSchema,
  dmsReportQuerySchema,
  dmsSettingsSchema,
  listDmsDocumentsQuerySchema,
  updateDmsCategorySchema,
  updateDmsDocumentSchema,
  updateDmsFolderSchema,
  uploadDmsVersionSchema,
  upsertDmsPermissionSchema,
} from '@revotek/shared';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { dmsService } from './dms.service.js';

const docIdParam = z.object({ docId: z.string().uuid() });
const versionIdParam = z.object({ docId: z.string().uuid(), versionId: z.string().uuid() });
const categoryIdParam = z.object({ categoryId: z.string().uuid() });
const folderIdParam = z.object({ folderId: z.string().uuid() });
const permIdParam = z.object({ permId: z.string().uuid() });
const shareIdParam = z.object({ shareId: z.string().uuid() });

function getMeta(req: Request) {
  const auth = getAuthContext(req)!;
  return {
    actorUserId: auth.user.id,
    ipAddress: req.ip ?? null,
    requestId: getRequestId(req),
  };
}

export async function getDmsDashboardController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await dmsService.getDashboard(getAuthContext(req)!));
  } catch (err) {
    next(err);
  }
}

export async function listDmsDocumentsController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = listDmsDocumentsQuerySchema.parse(req.query);
    const result = await dmsService.listDocuments(query, getAuthContext(req)!);
    sendSuccess(req, res, result.items, 200, result.pagination);
  } catch (err) {
    next(err);
  }
}

export async function getDmsDocumentController(req: Request, res: Response, next: NextFunction) {
  try {
    const { docId } = docIdParam.parse(req.params);
    sendSuccess(req, res, await dmsService.getDocumentById(docId, getAuthContext(req)!));
  } catch (err) {
    next(err);
  }
}

export async function createDmsDocumentController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createDmsDocumentSchema.parse(req.body);
    sendSuccess(req, res, await dmsService.createDocument(input, getAuthContext(req)!, getMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function updateDmsDocumentController(req: Request, res: Response, next: NextFunction) {
  try {
    const { docId } = docIdParam.parse(req.params);
    const input = updateDmsDocumentSchema.parse(req.body);
    sendSuccess(req, res, await dmsService.updateMetadata(docId, input, getAuthContext(req)!, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function uploadDmsVersionController(req: Request, res: Response, next: NextFunction) {
  try {
    const { docId } = docIdParam.parse(req.params);
    const input = uploadDmsVersionSchema.parse(req.body);
    sendSuccess(req, res, await dmsService.uploadNewVersion(docId, input, getAuthContext(req)!, getMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function restoreDmsVersionController(req: Request, res: Response, next: NextFunction) {
  try {
    const { docId, versionId } = versionIdParam.parse(req.params);
    sendSuccess(req, res, await dmsService.restoreVersion(docId, versionId, getAuthContext(req)!, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function getDmsDownloadUrlController(req: Request, res: Response, next: NextFunction) {
  try {
    const { docId } = docIdParam.parse(req.params);
    sendSuccess(req, res, await dmsService.getSignedDownloadUrl(docId, getAuthContext(req)!, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function getDmsVersionDownloadUrlController(req: Request, res: Response, next: NextFunction) {
  try {
    const { docId, versionId } = versionIdParam.parse(req.params);
    sendSuccess(req, res, await dmsService.getSignedDownloadUrl(docId, getAuthContext(req)!, getMeta(req), versionId));
  } catch (err) {
    next(err);
  }
}

export async function bulkDmsZipController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = dmsBulkZipSchema.parse(req.body);
    const zipBuffer = await dmsService.bulkDownloadZip(input, getAuthContext(req)!, getMeta(req));
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="revotek-documents-bundle.zip"');
    res.send(zipBuffer);
  } catch (err) {
    next(err);
  }
}

export async function submitDmsApprovalController(req: Request, res: Response, next: NextFunction) {
  try {
    const { docId } = docIdParam.parse(req.params);
    const input = dmsApprovalActionSchema.parse(req.body ?? {});
    sendSuccess(req, res, await dmsService.submitForApproval(docId, input, getAuthContext(req)!, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function approveDmsDocumentController(req: Request, res: Response, next: NextFunction) {
  try {
    const { docId } = docIdParam.parse(req.params);
    const input = dmsApprovalActionSchema.parse(req.body ?? {});
    sendSuccess(req, res, await dmsService.approveDocument(docId, input, getAuthContext(req)!, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function rejectDmsDocumentController(req: Request, res: Response, next: NextFunction) {
  try {
    const { docId } = docIdParam.parse(req.params);
    const input = dmsRejectActionSchema.parse(req.body);
    sendSuccess(req, res, await dmsService.rejectDocument(docId, 'reject', input, getAuthContext(req)!, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function requestDmsChangesController(req: Request, res: Response, next: NextFunction) {
  try {
    const { docId } = docIdParam.parse(req.params);
    const input = dmsRejectActionSchema.parse(req.body);
    sendSuccess(req, res, await dmsService.rejectDocument(docId, 'changes_requested', input, getAuthContext(req)!, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function archiveDmsDocumentController(req: Request, res: Response, next: NextFunction) {
  try {
    const { docId } = docIdParam.parse(req.params);
    const input = dmsArchiveSchema.parse(req.body ?? {});
    sendSuccess(req, res, await dmsService.archiveDocument(docId, true, input, getAuthContext(req)!, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function restoreDmsDocumentController(req: Request, res: Response, next: NextFunction) {
  try {
    const { docId } = docIdParam.parse(req.params);
    const input = dmsArchiveSchema.parse(req.body ?? {});
    sendSuccess(req, res, await dmsService.archiveDocument(docId, false, input, getAuthContext(req)!, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function setDmsLegalHoldController(req: Request, res: Response, next: NextFunction) {
  try {
    const { docId } = docIdParam.parse(req.params);
    const input = dmsLegalHoldSchema.parse(req.body);
    sendSuccess(req, res, await dmsService.setLegalHold(docId, input, getAuthContext(req)!, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function deleteDmsDocumentController(req: Request, res: Response, next: NextFunction) {
  try {
    const { docId } = docIdParam.parse(req.params);
    sendSuccess(req, res, await dmsService.deleteDocument(docId, getAuthContext(req)!, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function toggleDmsFavoriteController(req: Request, res: Response, next: NextFunction) {
  try {
    const { docId } = docIdParam.parse(req.params);
    sendSuccess(req, res, await dmsService.toggleFavorite(docId, getAuthContext(req)!));
  } catch (err) {
    next(err);
  }
}

export async function moveDmsDocumentController(req: Request, res: Response, next: NextFunction) {
  try {
    const { docId } = docIdParam.parse(req.params);
    const input = dmsMoveDocumentSchema.parse(req.body);
    sendSuccess(req, res, await dmsService.moveDocument(docId, input, getAuthContext(req)!, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function upsertDmsPermissionController(req: Request, res: Response, next: NextFunction) {
  try {
    const { docId } = docIdParam.parse(req.params);
    const input = upsertDmsPermissionSchema.parse(req.body);
    sendSuccess(req, res, await dmsService.upsertPermission(docId, input, getAuthContext(req)!, getMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function revokeDmsPermissionController(req: Request, res: Response, next: NextFunction) {
  try {
    const { permId } = permIdParam.parse(req.params);
    sendSuccess(req, res, await dmsService.revokePermission(permId, getAuthContext(req)!, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function createDmsShareController(req: Request, res: Response, next: NextFunction) {
  try {
    const { docId } = docIdParam.parse(req.params);
    const input = createDmsShareSchema.parse(req.body);
    sendSuccess(req, res, await dmsService.createShare(docId, input, getAuthContext(req)!, getMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function revokeDmsShareController(req: Request, res: Response, next: NextFunction) {
  try {
    const { shareId } = shareIdParam.parse(req.params);
    sendSuccess(req, res, await dmsService.revokeShare(shareId, getAuthContext(req)!, getMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listDmsCategoriesController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await dmsService.listCategories());
  } catch (err) {
    next(err);
  }
}

export async function createDmsCategoryController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createDmsCategorySchema.parse(req.body);
    sendSuccess(req, res, await dmsService.createCategory(input, getAuthContext(req)!.user.id), 201);
  } catch (err) {
    next(err);
  }
}

export async function updateDmsCategoryController(req: Request, res: Response, next: NextFunction) {
  try {
    const { categoryId } = categoryIdParam.parse(req.params);
    const input = updateDmsCategorySchema.parse(req.body);
    sendSuccess(req, res, await dmsService.updateCategory(categoryId, input, getAuthContext(req)!.user.id));
  } catch (err) {
    next(err);
  }
}

export async function listDmsFoldersController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await dmsService.listFolders());
  } catch (err) {
    next(err);
  }
}

export async function createDmsFolderController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createDmsFolderSchema.parse(req.body);
    sendSuccess(req, res, await dmsService.createFolder(input, getAuthContext(req)!.user.id), 201);
  } catch (err) {
    next(err);
  }
}

export async function updateDmsFolderController(req: Request, res: Response, next: NextFunction) {
  try {
    const { folderId } = folderIdParam.parse(req.params);
    const input = updateDmsFolderSchema.parse(req.body);
    sendSuccess(req, res, await dmsService.updateFolder(folderId, input, getAuthContext(req)!.user.id));
  } catch (err) {
    next(err);
  }
}

export async function archiveDmsFolderController(req: Request, res: Response, next: NextFunction) {
  try {
    const { folderId } = folderIdParam.parse(req.params);
    sendSuccess(req, res, await dmsService.archiveFolder(folderId, getAuthContext(req)!.user.id));
  } catch (err) {
    next(err);
  }
}

export async function getDmsSettingsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await dmsService.getSettings());
  } catch (err) {
    next(err);
  }
}

export async function updateDmsSettingsController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = dmsSettingsSchema.parse(req.body);
    sendSuccess(req, res, await dmsService.updateSettings(input, getAuthContext(req)!.user.id));
  } catch (err) {
    next(err);
  }
}

export async function syncDmsExpiryController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await dmsService.syncExpiryReminders());
  } catch (err) {
    next(err);
  }
}

export async function listDmsActivityController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await dmsService.getActivityFeed(getAuthContext(req)!));
  } catch (err) {
    next(err);
  }
}

export async function listDmsOrphansController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await dmsService.listOrphans());
  } catch (err) {
    next(err);
  }
}

export async function cleanupDmsOrphansController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await dmsService.cleanupOrphans());
  } catch (err) {
    next(err);
  }
}

export async function getDmsReportsController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = dmsReportQuerySchema.parse(req.query);
    sendSuccess(req, res, await dmsService.generateReport(query, getAuthContext(req)!));
  } catch (err) {
    next(err);
  }
}

export async function downloadDmsReportPdfController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = dmsReportQuerySchema.parse(req.query);
    const pdfBuffer = await dmsService.generateReportPdf(query, getAuthContext(req)!);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="revotek-dms-${query.reportType}.pdf"`);
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
}
