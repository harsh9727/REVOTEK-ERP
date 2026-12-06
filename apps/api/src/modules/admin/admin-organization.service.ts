import { and, asc, eq, isNull } from 'drizzle-orm';
import { getDb } from '../../db/index.js';
import {
  departments,
  designations,
  employees,
  roles,
  userRoles,
  users,
} from '../../db/schema/index.js';

export interface AdminDepartmentSummaryItem {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
  headEmployeeId: string | null;
  headEmployeeName: string | null;
  headEmployeeCode: string | null;
  employeeCount: number;
  linkedUserCount: number;
  designationCount: number;
  designations: Array<{
    id: string;
    code: string;
    name: string;
    level: number;
    isActive: boolean;
  }>;
}

export interface OrgHierarchyNodeItem {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  status: string;
  departmentId: string;
  departmentName: string;
  designationId: string;
  designationName: string;
  designationLevel: number;
  reportingManagerId: string | null;
  userId: string | null;
  userStatus: string | null;
  userRoles: string[];
  directReportCount: number;
}

export const adminOrganizationService = {
  async getDepartmentsSummary(): Promise<AdminDepartmentSummaryItem[]> {
    const db = getDb();

    const [deptRows, desigRows, empRows] = await Promise.all([
      db
        .select({
          id: departments.id,
          code: departments.code,
          name: departments.name,
          description: departments.description,
          isActive: departments.isActive,
          headEmployeeId: departments.headEmployeeId,
        })
        .from(departments)
        .where(isNull(departments.deletedAt))
        .orderBy(asc(departments.name)),
      db
        .select({
          id: designations.id,
          code: designations.code,
          name: designations.name,
          departmentId: designations.departmentId,
          level: designations.level,
          isActive: designations.isActive,
        })
        .from(designations)
        .where(isNull(designations.deletedAt))
        .orderBy(asc(designations.level), asc(designations.name)),
      db
        .select({
          id: employees.id,
          employeeCode: employees.employeeCode,
          fullName: employees.fullName,
          departmentId: employees.departmentId,
          userId: employees.userId,
          userDeletedAt: users.deletedAt,
        })
        .from(employees)
        .leftJoin(users, eq(employees.userId, users.id))
        .where(isNull(employees.deletedAt)),
    ]);

    const empById = new Map(empRows.map((e) => [e.id, e]));

    return deptRows.map((dept) => {
      const deptEmployees = empRows.filter((e) => e.departmentId === dept.id);
      const deptDesigs = desigRows.filter((d) => d.departmentId === dept.id);
      const head = dept.headEmployeeId ? empById.get(dept.headEmployeeId) : undefined;

      return {
        id: dept.id,
        code: dept.code,
        name: dept.name,
        description: dept.description,
        isActive: dept.isActive,
        headEmployeeId: dept.headEmployeeId,
        headEmployeeName: head?.fullName ?? null,
        headEmployeeCode: head?.employeeCode ?? null,
        employeeCount: deptEmployees.length,
        linkedUserCount: deptEmployees.filter((e) => e.userId && !e.userDeletedAt).length,
        designationCount: deptDesigs.length,
        designations: deptDesigs.map((d) => ({
          id: d.id,
          code: d.code,
          name: d.name,
          level: d.level,
          isActive: d.isActive,
        })),
      };
    });
  },

  async getOrgHierarchy(): Promise<{
    nodes: OrgHierarchyNodeItem[];
    stats: {
      totalEmployees: number;
      linkedErpUsers: number;
      departmentsCovered: number;
      rootLeaders: number;
    };
  }> {
    const db = getDb();

    const [empRows, roleRows] = await Promise.all([
      db
        .select({
          id: employees.id,
          employeeCode: employees.employeeCode,
          fullName: employees.fullName,
          email: employees.email,
          status: employees.status,
          departmentId: employees.departmentId,
          departmentName: departments.name,
          designationId: employees.designationId,
          designationName: designations.name,
          designationLevel: designations.level,
          reportingManagerId: employees.reportingManagerId,
          userId: employees.userId,
          userStatus: users.status,
          userDeletedAt: users.deletedAt,
        })
        .from(employees)
        .innerJoin(departments, eq(employees.departmentId, departments.id))
        .innerJoin(designations, eq(employees.designationId, designations.id))
        .leftJoin(users, and(eq(employees.userId, users.id), isNull(users.deletedAt)))
        .where(isNull(employees.deletedAt))
        .orderBy(asc(designations.level), asc(employees.fullName)),
      db
        .select({
          userId: userRoles.userId,
          roleName: roles.name,
        })
        .from(userRoles)
        .innerJoin(roles, eq(userRoles.roleId, roles.id))
        .where(isNull(roles.deletedAt)),
    ]);

    const rolesByUser = new Map<string, string[]>();
    for (const r of roleRows) {
      const list = rolesByUser.get(r.userId) ?? [];
      list.push(r.roleName);
      rolesByUser.set(r.userId, list);
    }

    const reportCounts = new Map<string, number>();
    for (const e of empRows) {
      if (e.reportingManagerId) {
        reportCounts.set(e.reportingManagerId, (reportCounts.get(e.reportingManagerId) ?? 0) + 1);
      }
    }

    const validIds = new Set(empRows.map((e) => e.id));
    const nodes: OrgHierarchyNodeItem[] = empRows.map((e) => ({
      id: e.id,
      employeeCode: e.employeeCode,
      fullName: e.fullName,
      email: e.email,
      status: e.status,
      departmentId: e.departmentId,
      departmentName: e.departmentName,
      designationId: e.designationId,
      designationName: e.designationName,
      designationLevel: e.designationLevel,
      reportingManagerId:
        e.reportingManagerId && validIds.has(e.reportingManagerId) ? e.reportingManagerId : null,
      userId: e.userDeletedAt ? null : e.userId,
      userStatus: e.userDeletedAt ? null : e.userStatus,
      userRoles: e.userId && !e.userDeletedAt ? (rolesByUser.get(e.userId) ?? []) : [],
      directReportCount: reportCounts.get(e.id) ?? 0,
    }));

    const deptSet = new Set(nodes.map((n) => n.departmentId));
    return {
      nodes,
      stats: {
        totalEmployees: nodes.length,
        linkedErpUsers: nodes.filter((n) => Boolean(n.userId)).length,
        departmentsCovered: deptSet.size,
        rootLeaders: nodes.filter((n) => !n.reportingManagerId).length,
      },
    };
  },
};
