import { Router } from 'express';
import { healthCheckController } from './health.controller.js';

export function createHealthRouter(): Router {
  const router = Router();
  router.get('/', healthCheckController);
  return router;
}
