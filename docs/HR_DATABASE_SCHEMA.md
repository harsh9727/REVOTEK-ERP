# Revotek Elevators ERP — HR Database Schema Reference

Last updated: 2026-11-29  
ORM: Drizzle ORM (`apps/api/src/db/schema/`)  
Latest HR Migration: `apps/api/src/db/migrations/0019_right_mongu.sql` (applied & verified against PostgreSQL)

---

## 1. Core HR & Org Tables (`apps/api/src/db/schema/hr.ts`)

- **`departments`**: `id`, `code`, `name`, `headEmployeeId` *(self-ref department head)*, `description`, `status`, audit columns.
- **`designations`**: `id`, `code`, `name`, `departmentId` *(FK -> departments)*, `level` *(hierarchy rank 1–10)*, `description`, `status`, audit columns.
- **`employees`**: `id`, `userId` *(unique nullable FK -> users)*, `employeeCode` *(unique `EMP-XXXX`)*, `firstName`, `middleName`, `lastName`, `fullName`, `profilePhotoMediaId` *(FK -> media_assets)*, `phone`, `personalMobile`, `officialMobile`, `email`, `personalEmail`, `officialEmail`, `dateOfBirth`, `gender`, `bloodGroup`, `departmentId`, `designationId`, `reportingManagerId`, `employmentType`, `employmentStatus`, `joiningDate`, `probationStartDate`, `probationEndDate`, `confirmationDate`, `workLocation`, `assignedShiftId` *(FK -> shifts)*, `currentAddress`, `permanentAddress`, `emergencyContactName`, `emergencyContactPhone`, `emergencyContactRelationship`, `status`, `deletedAt`, audit columns.
- **`employee_documents`**: `id`, `employeeId`, `documentType`, `title`, `documentNumber`, `fileUrl`, `mediaAssetId`, `issueDate`, `expiryDate`, `verificationStatus`, `verifiedBy`, `verifiedAt`, `rejectionReason`, `notes`, audit columns.
- **`performance_reviews`**: `id`, `employeeId`, `reviewPeriod`, `reviewCycle`, `reviewDate`, `reviewerId`, `rating`, `attendanceScore`, `taskCompletionScore`, `qualityScore`, `strengths`, `improvements`, `goalsSummary`, `promotionRecommended`, `incrementRecommendedPercent`, `status`, audit columns.
- **`performance_goals`**: `id`, `employeeId`, `title`, `description`, `targetMetric`, `targetDate`, `weightPercent`, `progressPercent`, `status`, `reviewerComment`, audit columns.

---

## 2. Attendance, Leave, Shift & Holiday Tables (`apps/api/src/db/schema/attendance.ts`)

- **`shifts`**: `id`, `code`, `name`, `startTime`, `endTime`, `breakMinutes`, `weeklyOffDays` *(jsonb number[])*, `graceMinutes`, `halfDayThresholdMinutes`, `overtimeEligible`, `isNightShift`, `isActive`, audit columns.
- **`shift_change_requests`**: `id`, `employeeId`, `requestedShiftId`, `effectiveFrom`, `reason`, `status`, `reviewedBy`, `reviewedAt`, `reviewNotes`.
- **`holidays`**: `id`, `holidayDate`, `name`, `departmentId` *(nullable dept-specific override)*, `isOptional`, `description`, audit columns.
- **`attendance_records`**: `id`, `employeeId`, `shiftId`, `attendanceDate`, `checkInAt`, `checkOutAt`, `workMinutes`, `overtimeMinutes`, `lateMinutes`, `earlyExitMinutes`, `overtimeApproved`, `overtimeApprovedBy`, `isFieldVisit`, `checkInLat`, `checkInLng`, `checkInAddress`, `checkOutLat`, `checkOutLng`, `sourceDeviceInfo`, `status` (`present|absent|half_day|late|on_leave|holiday|weekend|wfh`), `correctionReason`, `correctedBy`, `notes`. *(Unique `(employeeId, attendanceDate)`).*
- **`attendance_correction_requests`**: `id`, `employeeId`, `attendanceRecordId`, `attendanceDate`, `requestedCheckInAt`, `requestedCheckOutAt`, `requestedStatus`, `reason`, `status`, `reviewedBy`, `reviewedAt`, `reviewNotes`.
- **`leave_types`**, **`leave_balances`**, **`leave_balance_transactions`** *(accrual/debit/refund/manual_adjustment ledger)*, **`leave_requests`** *(supports `isHalfDay`, `halfDaySession`, `supportingMediaId`, `daysCount`, `status`)*.

---

## 3. Lifecycle, Training & Asset Tables (`apps/api/src/db/schema/hr-lifecycle.ts`)

- **`recruitment_jobs`**, **`recruitment_candidates`**, **`candidate_interviews`**
- **`employee_onboardings`**, **`onboarding_tasks`**
- **`employee_exits`** *(tracks `resignationDate`, `lastWorkingDay`, `noticePeriodDays`, `assetsReturned`, `toolsReturned`, `pendingTasksCleared`, `advancesSettled`, `exitInterviewCompleted`, `finalSettlementAmount`, `finalSettlementStatus`, `relievingLetterNumber`, `experienceLetterNumber`)*
- **`skills`**, **`employee_skills`**, **`training_programs`**, **`training_enrollments`** *(tracks certificates & expiry dates)*
- **`employee_asset_allocations`** *(links `employeeId` + inventory `itemId` + `warehouseId` + `stockMovementId` + acknowledgment & return states)*

---

## 4. Payroll Tables (`apps/api/src/db/schema/payroll.ts`)

- **`salary_structures`**: `basicPay`, `hra`, `allowances`, `pfDeduction`, `esiDeduction`, `professionalTax`, `otherDeductions`, `grossPay`, `netPay`, `bankAccountNumber`, `bankIfscCode`, `bankName`, `uanNumber`, `esicNumber`, `pfApplicable`, `esiApplicable`, `ptApplicable`, `effectiveFrom`, `isActive`.
- **`salary_advances`**, **`employee_loans`** *(with `settledAmount`, `monthlyInstallment`, status)*
- **`payroll_attendance_reviews`**, **`payroll_runs`** *(monthly totals + linked Finance `expenseId`)*, **`payroll_items`** *(full attendance breakdown, `earnedBasicPay`, `earnedGrossPay`, `overtimePay`, `pfAmount`, `esiAmount`, `ptAmount`, `advanceRecovery`, `loanDeduction`, `netPayable`, unique `payslipNumber`)*.
