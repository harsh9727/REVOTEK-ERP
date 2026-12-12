import { usersRepository } from './users.repository.js';

/** Flagged sensitive in the catalog, but every employee holds it and it only opens their own payslips. */
const SELF_SERVICE_PERMISSIONS = new Set(['payslips.read']);

/**
 * Sensitive permissions that the given roles carry and the actor does not hold. Whoever may assign such a
 * role, or set the password of someone who has it, can use those permissions, so both need them first.
 */
export async function findSensitivePermissionsActorLacks(
  roleIds: string[],
  actorPermissions: string[],
): Promise<string[]> {
  const held = new Set(actorPermissions);
  const codes = await usersRepository.getSensitivePermissionCodesByRoleIds(roleIds);
  return codes.filter((code) => !held.has(code) && !SELF_SERVICE_PERMISSIONS.has(code));
}
