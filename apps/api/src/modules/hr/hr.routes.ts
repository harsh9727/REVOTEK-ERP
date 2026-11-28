import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/auth.js';
import {
  archiveDepartmentController,
  archiveEmployeeController,
  createDepartmentController,
  createDesignationController,
  createDocumentController,
  createEmployeeController,
  createPerformanceController,
  getEmployeeController,
  listDepartmentsController,
  listDesignationsController,
  listDocumentsController,
  listEmployeesController,
  listPerformanceController,
  updateDepartmentController,
  updateDesignationController,
  updateDocumentController,
  updateEmployeeController,
  updatePerformanceController,
} from './hr.controller.js';

export function createHrRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // Departments
  router.get('/departments', requirePermission('departments.read'), listDepartmentsController);
  router.post('/departments', requirePermission('departments.create'), createDepartmentController);
  router.patch('/departments/:departmentId', requirePermission('departments.update'), updateDepartmentController);
  router.post('/departments/:departmentId/archive', requirePermission('departments.delete'), archiveDepartmentController);

  // Designations
  router.get('/designations', requirePermission('designations.read'), listDesignationsController);
  router.post('/designations', requirePermission('designations.create'), createDesignationController);
  router.patch('/designations/:designationId', requirePermission('designations.update'), updateDesignationController);

  // Employees
  router.get('/employees', requirePermission('employees.read'), listEmployeesController);
  router.post('/employees', requirePermission('employees.create'), createEmployeeController);
  router.get('/employees/:employeeId', requirePermission('employees.read'), getEmployeeController);
  router.patch('/employees/:employeeId', requirePermission('employees.update'), updateEmployeeController);
  router.post('/employees/:employeeId/archive', requirePermission('employees.delete'), archiveEmployeeController);

  // Employee Documents
  router.get('/documents', requirePermission('employee_documents.read'), listDocumentsController);
  router.post('/documents', requirePermission('employee_documents.create'), createDocumentController);
  router.patch('/documents/:documentId', requirePermission('employee_documents.update'), updateDocumentController);

  // Performance Reviews
  router.get('/performance', requirePermission('performance.read'), listPerformanceController);
  router.post('/performance', requirePermission('performance.create'), createPerformanceController);
  router.patch('/performance/:reviewId', requirePermission('performance.update'), updatePerformanceController);

  return router;
}
