import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import {
  allocateEmployeeAssetSchema,
  assignEmployeeSkillSchema,
  convertCandidateToEmployeeSchema,
  createCandidateSchema,
  createEmployeeExitSchema,
  createRecruitmentJobSchema,
  createSkillSchema,
  createTrainingProgramSchema,
  enrollTrainingSchema,
  initiateOnboardingSchema,
  returnEmployeeAssetSchema,
  scheduleInterviewSchema,
  updateCandidateStageSchema,
  updateEmployeeExitSchema,
  updateInterviewFeedbackSchema,
  updateOnboardingItemSchema,
  updateRecruitmentJobSchema,
  updateTrainingEnrollmentSchema,
} from '@revotek/shared';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { hrLifecycleService } from './hr-lifecycle.service.js';

function getActorMeta(req: Request) {
  const auth = getAuthContext(req);
  if (!auth) throw new UnauthorizedError();
  return {
    actorUserId: auth.user.id,
    ipAddress: req.ip ?? null,
    requestId: getRequestId(req),
  };
}

function getRequiredAuth(req: Request) {
  const auth = getAuthContext(req);
  if (!auth) throw new UnauthorizedError();
  return auth;
}

export async function listRecruitmentJobsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await hrLifecycleService.listJobs());
  } catch (err) {
    next(err);
  }
}

export async function createRecruitmentJobController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createRecruitmentJobSchema.parse(req.body);
    sendSuccess(req, res, await hrLifecycleService.createJob(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function updateRecruitmentJobController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { jobId } = z.object({ jobId: z.string().uuid() }).parse(req.params);
    const input = updateRecruitmentJobSchema.parse(req.body);
    sendSuccess(req, res, await hrLifecycleService.updateJob(jobId, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listCandidatesController(req: Request, res: Response, next: NextFunction) {
  try {
    const { jobId } = z.object({ jobId: z.string().uuid().optional() }).parse(req.query);
    sendSuccess(req, res, await hrLifecycleService.listCandidates(jobId));
  } catch (err) {
    next(err);
  }
}

export async function createCandidateController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createCandidateSchema.parse(req.body);
    sendSuccess(req, res, await hrLifecycleService.createCandidate(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function updateCandidateStageController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { candidateId } = z.object({ candidateId: z.string().uuid() }).parse(req.params);
    const input = updateCandidateStageSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await hrLifecycleService.updateCandidateStage(candidateId, input, getActorMeta(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function listInterviewsController(req: Request, res: Response, next: NextFunction) {
  try {
    const { candidateId } = z.object({ candidateId: z.string().uuid().optional() }).parse(req.query);
    sendSuccess(req, res, await hrLifecycleService.listInterviews(candidateId));
  } catch (err) {
    next(err);
  }
}

export async function scheduleInterviewController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = scheduleInterviewSchema.parse(req.body);
    sendSuccess(req, res, await hrLifecycleService.scheduleInterview(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function updateInterviewFeedbackController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { interviewId } = z.object({ interviewId: z.string().uuid() }).parse(req.params);
    const input = updateInterviewFeedbackSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await hrLifecycleService.updateInterviewFeedback(interviewId, input, getActorMeta(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function convertCandidateController(req: Request, res: Response, next: NextFunction) {
  try {
    const { candidateId } = z.object({ candidateId: z.string().uuid() }).parse(req.params);
    const input = convertCandidateToEmployeeSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await hrLifecycleService.convertCandidateToEmployee(candidateId, input, getActorMeta(req)),
      201,
    );
  } catch (err) {
    next(err);
  }
}

export async function listOnboardingsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await hrLifecycleService.listOnboardings());
  } catch (err) {
    next(err);
  }
}

export async function initiateOnboardingController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = initiateOnboardingSchema.parse(req.body);
    sendSuccess(req, res, await hrLifecycleService.initiateOnboarding(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function updateOnboardingItemController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { itemId } = z.object({ itemId: z.string().uuid() }).parse(req.params);
    const input = updateOnboardingItemSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await hrLifecycleService.updateOnboardingItem(itemId, input, getActorMeta(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function listExitsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await hrLifecycleService.listExits(getRequiredAuth(req)));
  } catch (err) {
    next(err);
  }
}

export async function createExitController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createEmployeeExitSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await hrLifecycleService.createExit(input, getActorMeta(req), getRequiredAuth(req)),
      201,
    );
  } catch (err) {
    next(err);
  }
}

export async function updateExitController(req: Request, res: Response, next: NextFunction) {
  try {
    const { exitId } = z.object({ exitId: z.string().uuid() }).parse(req.params);
    const input = updateEmployeeExitSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await hrLifecycleService.updateExit(exitId, input, getActorMeta(req), getRequiredAuth(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function listSkillsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await hrLifecycleService.listSkills());
  } catch (err) {
    next(err);
  }
}

export async function createSkillController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createSkillSchema.parse(req.body);
    sendSuccess(req, res, await hrLifecycleService.createSkill(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listEmployeeSkillsController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { employeeId } = z.object({ employeeId: z.string().uuid().optional() }).parse(req.query);
    sendSuccess(
      req,
      res,
      await hrLifecycleService.listEmployeeSkills(employeeId, getRequiredAuth(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function assignEmployeeSkillController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = assignEmployeeSkillSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await hrLifecycleService.assignEmployeeSkill(input, getActorMeta(req)),
      201,
    );
  } catch (err) {
    next(err);
  }
}

export async function listTrainingProgramsController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    sendSuccess(req, res, await hrLifecycleService.listTrainingPrograms());
  } catch (err) {
    next(err);
  }
}

export async function createTrainingProgramController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createTrainingProgramSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await hrLifecycleService.createTrainingProgram(input, getActorMeta(req)),
      201,
    );
  } catch (err) {
    next(err);
  }
}

export async function listTrainingEnrollmentsController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { programId } = z.object({ programId: z.string().uuid().optional() }).parse(req.query);
    sendSuccess(
      req,
      res,
      await hrLifecycleService.listTrainingEnrollments(programId, getRequiredAuth(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function enrollTrainingController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = enrollTrainingSchema.parse(req.body);
    sendSuccess(req, res, await hrLifecycleService.enrollTraining(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function updateTrainingEnrollmentController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { enrollmentId } = z.object({ enrollmentId: z.string().uuid() }).parse(req.params);
    const input = updateTrainingEnrollmentSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await hrLifecycleService.updateTrainingEnrollment(enrollmentId, input, getActorMeta(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function listAssetAllocationsController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { employeeId } = z.object({ employeeId: z.string().uuid().optional() }).parse(req.query);
    sendSuccess(
      req,
      res,
      await hrLifecycleService.listAssetAllocations(employeeId, getRequiredAuth(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function allocateEmployeeAssetController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = allocateEmployeeAssetSchema.parse(req.body);
    sendSuccess(req, res, await hrLifecycleService.allocateAsset(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function returnEmployeeAssetController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { allocationId } = z.object({ allocationId: z.string().uuid() }).parse(req.params);
    const input = returnEmployeeAssetSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await hrLifecycleService.returnAsset(allocationId, input, getActorMeta(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function acknowledgeEmployeeAssetController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { allocationId } = z.object({ allocationId: z.string().uuid() }).parse(req.params);
    sendSuccess(
      req,
      res,
      await hrLifecycleService.acknowledgeAsset(
        allocationId,
        getActorMeta(req),
        getRequiredAuth(req),
      ),
    );
  } catch (err) {
    next(err);
  }
}
