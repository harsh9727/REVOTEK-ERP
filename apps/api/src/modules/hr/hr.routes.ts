import { Router } from 'express';
import { requireAuth, requireAnyPermission, requirePermission } from '../../middleware/auth.js';
import {
  allocateEmployeeAssetController,
  assignEmployeeSkillController,
  acknowledgeEmployeeAssetController,
  convertCandidateController,
  createCandidateController,
  createExitController,
  createRecruitmentJobController,
  createSkillController,
  createTrainingProgramController,
  enrollTrainingController,
  initiateOnboardingController,
  listAssetAllocationsController,
  listCandidatesController,
  listEmployeeSkillsController,
  listExitsController,
  listInterviewsController,
  listOnboardingsController,
  listRecruitmentJobsController,
  listSkillsController,
  listTrainingEnrollmentsController,
  listTrainingProgramsController,
  returnEmployeeAssetController,
  scheduleInterviewController,
  updateCandidateStageController,
  updateExitController,
  updateInterviewFeedbackController,
  updateOnboardingItemController,
  updateRecruitmentJobController,
  updateTrainingEnrollmentController,
} from './hr-lifecycle.controller.js';
import { createHrRequestsRouter } from '../ess/ess.routes.js';
import {
  archiveDepartmentController,
  archiveDesignationController,
  archiveEmployeeController,
  createDepartmentController,
  createDesignationController,
  createEmployeeController,
  createEmployeeDocumentController,
  createPerformanceGoalController,
  createPerformanceReviewController,
  getEmployeeController,
  getEmployeeDocumentDownloadUrlController,
  getEmployeeProfileController,
  getHrDashboardController,
  getHrSettingsController,
  getMyHrProfileController,
  listDepartmentsController,
  listDesignationsController,
  listEmployeeDocumentsController,
  listEmployeesController,
  listPerformanceGoalsController,
  listPerformanceReviewsController,
  listWorkLocationsController,
  updateDepartmentController,
  updateDesignationController,
  updateEmployeeController,
  updateEmployeeDocumentController,
  updateHrSettingsController,
  updateMyHrProfileController,
  updatePerformanceGoalController,
  updatePerformanceReviewController,
} from './hr.controller.js';

export function createHrRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // Dashboard & Settings & Self-Service Profile
  router.get('/dashboard', requirePermission('employees.read'), getHrDashboardController);
  router.get('/me', getMyHrProfileController);
  router.patch('/me', updateMyHrProfileController);
  router.get('/settings', requirePermission('hr.settings.read'), getHrSettingsController);
  router.patch('/settings', requirePermission('hr.settings.update'), updateHrSettingsController);

  // Departments
  router.get('/departments', requirePermission('departments.read'), listDepartmentsController);
  router.post('/departments', requirePermission('departments.create'), createDepartmentController);
  router.patch(
    '/departments/:departmentId',
    requirePermission('departments.update'),
    updateDepartmentController,
  );
  router.post(
    '/departments/:departmentId/archive',
    requirePermission('departments.delete'),
    archiveDepartmentController,
  );

  // Designations
  router.get('/designations', requirePermission('designations.read'), listDesignationsController);
  router.post('/designations', requirePermission('designations.create'), createDesignationController);
  router.patch(
    '/designations/:designationId',
    requirePermission('designations.update'),
    updateDesignationController,
  );
  router.post(
    '/designations/:designationId/archive',
    requirePermission('designations.delete'),
    archiveDesignationController,
  );

  // Employees
  router.get('/employees', requirePermission('employees.read'), listEmployeesController);
  router.get('/employees/work-locations', requirePermission('employees.read'), listWorkLocationsController);
  router.post('/employees', requirePermission('employees.create'), createEmployeeController);
  router.get('/employees/:employeeId', requirePermission('employees.read'), getEmployeeController);
  router.get(
    '/employees/:employeeId/profile',
    requirePermission('employees.read'),
    getEmployeeProfileController,
  );
  router.patch(
    '/employees/:employeeId',
    requirePermission('employees.update'),
    updateEmployeeController,
  );
  router.post(
    '/employees/:employeeId/archive',
    requirePermission('employees.delete'),
    archiveEmployeeController,
  );

  // Documents
  router.get('/documents', requirePermission('employee_documents.read'), listEmployeeDocumentsController);
  router.post(
    '/documents',
    requirePermission('employee_documents.create'),
    createEmployeeDocumentController,
  );
  router.patch(
    '/documents/:documentId',
    requirePermission('employee_documents.verify'),
    updateEmployeeDocumentController,
  );
  router.get(
    '/documents/:documentId/download-url',
    requirePermission('employee_documents.read'),
    getEmployeeDocumentDownloadUrlController,
  );

  // Performance Reviews & Goals
  router.get(
    '/performance-reviews',
    requirePermission('performance.read'),
    listPerformanceReviewsController,
  );
  router.post(
    '/performance-reviews',
    requirePermission('performance.create'),
    createPerformanceReviewController,
  );
  router.patch(
    '/performance-reviews/:reviewId',
    requirePermission('performance.update'),
    updatePerformanceReviewController,
  );
  // Backwards-compatible aliases for /hr/performance
  router.get(
    '/performance',
    requirePermission('performance.read'),
    listPerformanceReviewsController,
  );
  router.post(
    '/performance',
    requirePermission('performance.create'),
    createPerformanceReviewController,
  );
  router.patch(
    '/performance/:reviewId',
    requirePermission('performance.update'),
    updatePerformanceReviewController,
  );
  router.get('/goals', requirePermission('performance.read'), listPerformanceGoalsController);
  router.post('/goals', requirePermission('performance.create'), createPerformanceGoalController);
  router.patch('/goals/:goalId', requirePermission('performance.update'), updatePerformanceGoalController);

  // Recruitment
  router.get('/recruitment/jobs', requirePermission('recruitment.read'), listRecruitmentJobsController);
  router.post(
    '/recruitment/jobs',
    requirePermission('recruitment.create'),
    createRecruitmentJobController,
  );
  router.patch(
    '/recruitment/jobs/:jobId',
    requirePermission('recruitment.update'),
    updateRecruitmentJobController,
  );
  router.get('/recruitment/candidates', requirePermission('recruitment.read'), listCandidatesController);
  router.post(
    '/recruitment/candidates',
    requirePermission('recruitment.create'),
    createCandidateController,
  );
  router.patch(
    '/recruitment/candidates/:candidateId/stage',
    requirePermission('recruitment.update'),
    updateCandidateStageController,
  );
  router.post(
    '/recruitment/candidates/:candidateId/convert',
    requirePermission('employees.create'),
    convertCandidateController,
  );
  router.get('/recruitment/interviews', requirePermission('recruitment.read'), listInterviewsController);
  router.post(
    '/recruitment/interviews',
    requirePermission('recruitment.update'),
    scheduleInterviewController,
  );
  router.patch(
    '/recruitment/interviews/:interviewId',
    requirePermission('recruitment.update'),
    updateInterviewFeedbackController,
  );

  // Onboarding
  router.get('/onboarding', requirePermission('onboarding.read'), listOnboardingsController);
  router.post('/onboarding', requirePermission('onboarding.update'), initiateOnboardingController);
  router.patch(
    '/onboarding/items/:itemId',
    requirePermission('onboarding.update'),
    updateOnboardingItemController,
  );

  // Exits & F&F Clearance
  router.get('/exits', requirePermission('exit.read'), listExitsController);
  router.post('/exits', requirePermission('exit.create'), createExitController);
  router.patch(
    '/exits/:exitId',
    requireAnyPermission(['exit.update', 'exit.approve']),
    updateExitController,
  );

  // Skills & Training
  router.get('/skills', requirePermission('training.read'), listSkillsController);
  router.post('/skills', requirePermission('training.create'), createSkillController);
  router.get('/employee-skills', requirePermission('training.read'), listEmployeeSkillsController);
  router.post('/employee-skills', requirePermission('training.update'), assignEmployeeSkillController);
  router.get('/training/programs', requirePermission('training.read'), listTrainingProgramsController);
  router.post(
    '/training/programs',
    requirePermission('training.create'),
    createTrainingProgramController,
  );
  router.get(
    '/training/enrollments',
    requirePermission('training.read'),
    listTrainingEnrollmentsController,
  );
  router.post('/training/enrollments', requirePermission('training.create'), enrollTrainingController);
  router.patch(
    '/training/enrollments/:enrollmentId',
    requirePermission('training.update'),
    updateTrainingEnrollmentController,
  );

  // Self-Service Requests & HR Review
  router.use('/requests', createHrRequestsRouter());

  // Employee Asset Allocations (linked with Inventory)
  router.get('/assets', requirePermission('hr_assets.read'), listAssetAllocationsController);
  router.post('/assets', requirePermission('hr_assets.allocate'), allocateEmployeeAssetController);
  router.post(
    '/assets/:allocationId/return',
    requirePermission('hr_assets.allocate'),
    returnEmployeeAssetController,
  );
  router.post(
    '/assets/:allocationId/acknowledge',
    requireAuth,
    acknowledgeEmployeeAssetController,
  );

  return router;
}
