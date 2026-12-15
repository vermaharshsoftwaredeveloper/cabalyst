import { z } from 'zod';

const fileTargetItemSchema = z.union([
    z.string().trim().min(1),
    z.object({
        storageObjectId: z.string().trim().min(1).optional(),
        filePath: z.string().trim().min(1).optional(),
        fileUrl: z.string().trim().min(1).optional(),
    }).refine((v) => v.storageObjectId || v.filePath || v.fileUrl, {
        message: 'Each item must contain storageObjectId, filePath, or fileUrl.',
    }),
]);

export const batchStorageTargetSchema = z.object({
    items: z.array(fileTargetItemSchema).optional(),
    storageObjectIds: z.array(z.string().trim().min(1)).optional(),
    filePaths: z.array(z.string().trim().min(1)).optional(),
    folderType: z.enum(['DRIVER_KYC', 'KYC_DOCUMENTS', 'CALL_RECORDINGS', 'BOOKING_RECORDINGS']).optional(),
    folderId: z.string().trim().min(1).optional(),
    mode: z.enum(['stream', 'urls']).optional(),
}).refine(
    (data) =>
        (Array.isArray(data.items) && data.items.length > 0) ||
        (Array.isArray(data.storageObjectIds) && data.storageObjectIds.length > 0) ||
        (Array.isArray(data.filePaths) && data.filePaths.length > 0) ||
        Boolean(data.folderType && data.folderId),
    {
        message: 'Provide at least one file (items, storageObjectIds, filePaths) or a folder (folderType + folderId).',
    }
);

