import { describe, expect, it } from 'vitest';
import {
  APP_CONSTANTS,
  confirmMediaUploadSchema,
  createDepartmentSchema,
  createDesignationSchema,
  createEmployeeSchema,
  createLeaveTypeSchema,
  createShiftSchema,
  createSkillSchema,
  createTrainingProgramSchema,
  healthStatusSchema,
  MAX_IMAGE_UPLOAD_BYTES,
  mediaSignatureRequestSchema,
  paginationQuerySchema,
} from '../index.js';

describe('shared schemas', () => {
  it('applies default pagination values', () => {
    const parsed = paginationQuerySchema.parse({});
    expect(parsed.page).toBe(1);
    expect(parsed.pageSize).toBe(APP_CONSTANTS.defaultPageSize);
    expect(parsed.sortOrder).toBe('desc');
  });

  it('rejects pageSize exceeding maxPageSize', () => {
    const result = paginationQuerySchema.safeParse({ pageSize: 500 });
    expect(result.success).toBe(false);
  });

  it('validates health status payload', () => {
    const payload = {
      status: 'ok',
      service: 'revotek-erp-api',
      version: '0.1.0',
      environment: 'test',
      timestamp: new Date().toISOString(),
      uptimeSeconds: 12.4,
      database: {
        status: 'connected',
        latencyMs: 3,
      },
    };
    expect(healthStatusSchema.parse(payload)).toEqual(payload);
  });

  it('allows omitting auto-generated code/level/description fields and validates employee gender/country', () => {
    expect(createDepartmentSchema.parse({ name: 'Service Ops', isActive: true })).toMatchObject({
      name: 'Service Ops',
      isActive: true,
    });

    const desig = createDesignationSchema.parse({ name: 'Senior Technician', isActive: true });
    expect(desig.level).toBe(1);

    expect(
      createLeaveTypeSchema.parse({
        name: 'Casual Leave',
        annualQuotaDays: 12,
        isPaid: true,
        isActive: true,
      }),
    ).toMatchObject({ name: 'Casual Leave' });

    expect(
      createShiftSchema.parse({
        name: 'General Shift',
        startTime: '09:00',
        endTime: '18:00',
        graceMinutes: 15,
        isActive: true,
      }),
    ).toMatchObject({ name: 'General Shift' });

    expect(createSkillSchema.parse({ name: 'Shaft Safety' })).toMatchObject({
      name: 'Shaft Safety',
    });

    expect(
      createTrainingProgramSchema.parse({
        title: 'Safety Induction',
        trainerName: 'Ramesh',
        scheduledDate: '2026-12-01',
        durationHours: 4,
      }),
    ).toMatchObject({ title: 'Safety Induction' });

    const emp = createEmployeeSchema.parse({
      fullName: 'Rohan Kulkarni',
      email: 'rohan@revotek.in',
      phone: '9876543210',
      departmentId: '44444444-4444-4444-8444-444444444444',
      designationId: '55555555-5555-4555-8555-555555555555',
      employmentType: 'probation',
      status: 'probation',
      joiningDate: '2026-11-30',
      gender: 'male',
      country: 'India',
      state: 'Gujarat',
      city: 'Ahmedabad',
    });
    expect(emp.gender).toBe('male');
    expect(emp.country).toBe('India');

    const badGender = createEmployeeSchema.safeParse({
      fullName: 'Rohan Kulkarni',
      email: 'rohan@revotek.in',
      phone: '9876543210',
      departmentId: '44444444-4444-4444-8444-444444444444',
      designationId: '55555555-5555-4555-8555-555555555555',
      employmentType: 'probation',
      status: 'probation',
      joiningDate: '2026-11-30',
      gender: 'invalid_gender',
    });
    expect(badGender.success).toBe(false);
  });

  it('rejects images >= 500 KB across all media categories while allowing PDFs up to 10 MB', () => {
    const validImageSig = mediaSignatureRequestSchema.safeParse({
      category: 'employee_profile',
      relatedEntityType: 'employee',
      relatedEntityId: 'EMP-0001',
      filename: 'avatar.jpg',
      mimeType: 'image/jpeg',
      bytes: MAX_IMAGE_UPLOAD_BYTES - 1,
    });
    expect(validImageSig.success).toBe(true);

    const oversizedImageSig = mediaSignatureRequestSchema.safeParse({
      category: 'employee_document',
      relatedEntityType: 'employee',
      relatedEntityId: 'EMP-0001',
      filename: 'scan.png',
      mimeType: 'image/png',
      bytes: MAX_IMAGE_UPLOAD_BYTES,
    });
    expect(oversizedImageSig.success).toBe(false);

    const oversizedConfirm = confirmMediaUploadSchema.safeParse({
      publicId: 'revotek-erp/task_photo/123',
      resourceType: 'image',
      deliveryType: 'upload',
      bytes: 600 * 1024,
      originalFilename: 'photo.webp',
      mimeType: 'image/webp',
      category: 'task_photo',
      relatedEntityType: 'task',
      relatedEntityId: 'TASK-0001',
    });
    expect(oversizedConfirm.success).toBe(false);

    const validPdfSig = mediaSignatureRequestSchema.safeParse({
      category: 'employee_document',
      relatedEntityType: 'employee',
      relatedEntityId: 'EMP-0001',
      filename: 'contract.pdf',
      mimeType: 'application/pdf',
      bytes: 2 * 1024 * 1024,
    });
    expect(validPdfSig.success).toBe(true);
  });
});
