import { describe, expect, it } from 'vitest';
import {
  CUSTOMER_DOCUMENT_CATEGORIES,
  CUSTOMER_REPORT_TYPES,
  CUSTOMER_STATUSES,
  CUSTOMER_TYPES,
  changeCustomerStatusSchema,
  createCustomerAddressSchema,
  createCustomerContactSchema,
  createCustomerDocumentSchema,
  createCustomerSchema,
  createElevatorSchema,
  createSiteSchema,
  customerBulkOperationSchema,
  customerDashboardQuerySchema,
  customerReportQuerySchema,
  customerSettingsSchema,
  listCustomersQuerySchema,
  type CustomerItem,
} from '@revotek/shared';
import { INITIAL_ROLES, PERMISSION_CATALOG } from '../db/seed/rbac-catalog.js';
import {
  assertCanAccessCustomerRecord,
  canAccessCustomerRecord,
  maskCustomerItem,
  type CustomerAccessScope,
} from '../modules/customers/customers.scope.js';

function makeScope(overrides: Partial<CustomerAccessScope>): CustomerAccessScope {
  return {
    userId: 'user-1',
    roleCodes: ['sales_executive'],
    permissions: new Set(['customers.read']),
    isFullCustomerAdmin: false,
    isSalesExecutive: false,
    isCustomerCare: false,
    isTechnician: false,
    isAccountant: false,
    canViewFinance: false,
    canViewTaxIdentity: false,
    canViewConfidentialDocs: false,
    canBlacklist: false,
    ownEmployeeId: null,
    technicianCustomerIds: null,
    salesAllowedLeadCustomerIds: null,
    ...overrides,
  };
}

describe('Customer 360° Module Validation, Security & RBAC', () => {
  it('validates extended customer, address, contact, site, elevator & document schemas', () => {
    const cust = createCustomerSchema.parse({
      companyName: 'Skyline Towers Co-op Society',
      customerType: 'society',
      customerStatus: 'active',
      gstin: '24AABCS1234F1Z5',
      pan: 'AABCS1234F',
      primaryPhone: '9876543210',
      billingAddress: 'SG Highway, Ahmedabad',
      sameAsBillingAddress: true,
      city: 'Ahmedabad',
      state: 'Gujarat',
      isActive: true,
    });
    expect(cust.customerType).toBe('society');
    expect(cust.sameAsBillingAddress).toBe(true);

    const addr = createCustomerAddressSchema.parse({
      customerId: '11111111-1111-4111-8111-111111111111',
      addressType: 'branch',
      addressLine1: 'Plot 45, Prahladnagar',
      city: 'Ahmedabad',
      isPrimary: true,
    });
    expect(addr.country).toBe('India');
    expect(addr.isPrimary).toBe(true);

    const contact = createCustomerContactSchema.parse({
      customerId: '11111111-1111-4111-8111-111111111111',
      fullName: 'Kiran Desai',
      designation: 'Secretary',
      phone: '9825011122',
      preferredMethod: 'whatsapp',
      isPrimary: true,
    });
    expect(contact.preferredMethod).toBe('whatsapp');

    const site = createSiteSchema.parse({
      customerId: '11111111-1111-4111-8111-111111111111',
      siteName: 'Tower A Residency',
      buildingName: 'Block A & B',
      buildingType: 'Residential High-Rise',
      address: 'Bopal Main Road',
      city: 'Ahmedabad',
      floorsCount: 14,
      buildingsCount: 2,
      isActive: true,
    });
    expect(site.buildingsCount).toBe(2);

    const elevator = createElevatorSchema.parse({
      siteId: '22222222-2222-4222-8222-222222222222',
      elevatorName: 'Wing A Lift 1',
      brand: 'Revotek',
      makeModel: 'MRL Gearless 1000',
      elevatorType: 'passenger',
      driveType: 'mrl',
      capacityKg: 680,
      stopsCount: 14,
      speedMps: '1.75',
      status: 'operational',
    });
    expect(elevator.speedMps).toBe('1.75');

    const doc = createCustomerDocumentSchema.parse({
      customerId: '11111111-1111-4111-8111-111111111111',
      mediaAssetId: '33333333-3333-4333-8333-333333333333',
      category: 'amc_contract',
      documentName: 'Signed Annual Contract 2026-27',
      expiryDate: '2027-03-31',
      isConfidential: true,
    });
    expect(doc.status).toBe('active');
    expect(doc.isConfidential).toBe(true);
  });

  it('requires mandatory remarks when changing status to inactive, on_hold, or blacklisted', () => {
    expect(() =>
      changeCustomerStatusSchema.parse({ status: 'inactive', reason: '' }),
    ).toThrow();
    expect(() =>
      changeCustomerStatusSchema.parse({ status: 'on_hold' }),
    ).toThrow();
    expect(() =>
      changeCustomerStatusSchema.parse({ status: 'blacklisted', reason: 'no' }),
    ).toThrow();

    const okBlacklist = changeCustomerStatusSchema.parse({
      status: 'blacklisted',
      reason: 'Repeated non-payment of AMC invoices over 180 days',
    });
    expect(okBlacklist.status).toBe('blacklisted');

    const okActive = changeCustomerStatusSchema.parse({ status: 'active' });
    expect(okActive.status).toBe('active');
  });

  it('validates bulk operations, filters, dashboard, report enums & settings schemas', () => {
    expect(CUSTOMER_TYPES.length).toBeGreaterThanOrEqual(11);
    expect(CUSTOMER_STATUSES).toEqual(['potential', 'active', 'inactive', 'on_hold', 'blacklisted']);
    expect(CUSTOMER_DOCUMENT_CATEGORIES.length).toBeGreaterThanOrEqual(10);
    expect(CUSTOMER_REPORT_TYPES).toHaveLength(28);

    const bulk = customerBulkOperationSchema.parse({
      customerIds: ['11111111-1111-4111-8111-111111111111'],
      action: 'update_status',
      status: 'on_hold',
      reason: 'Pending GST verification',
    });
    expect(bulk.action).toBe('update_status');

    const query = listCustomersQuerySchema.parse({
      customerType: 'hospital',
      customerStatus: 'active',
      amcStatus: 'expiring',
    });
    expect(query.isArchived).toBe('false');

    const dash = customerDashboardQuerySchema.parse({});
    expect(dash.preset).toBe('month');

    const report = customerReportQuerySchema.parse({ reportType: 'active_amc_customers' });
    expect(report.reportType).toBe('active_amc_customers');

    const settings = customerSettingsSchema.parse({
      checkDuplicatePhone: true,
      checkDuplicateGstin: true,
      checkDuplicateCompany: false,
      autoAlertAmcExpiryDays: 45,
      customCustomerTypes: ['Co-working Hub'],
    });
    expect(settings.autoAlertAmcExpiryDays).toBe(45);
  });

  it('enforces IDOR scoping for technician & sales executive vs admins/accountants', () => {
    const techScope = makeScope({
      roleCodes: ['technician'],
      isTechnician: true,
      technicianCustomerIds: ['cust-assigned'],
    });
    expect(canAccessCustomerRecord(techScope, { id: 'cust-assigned' })).toBe(true);
    expect(canAccessCustomerRecord(techScope, { id: 'cust-other' })).toBe(false);
    expect(() =>
      assertCanAccessCustomerRecord(techScope, { id: 'cust-other' }),
    ).toThrow(/permission/i);

    const salesScope = makeScope({
      userId: 'user-sales-1',
      roleCodes: ['sales_executive'],
      isSalesExecutive: true,
      ownEmployeeId: 'emp-sales-1',
      salesAllowedLeadCustomerIds: ['cust-lead-converted'],
    });
    expect(canAccessCustomerRecord(salesScope, { id: 'c1', createdBy: 'user-sales-1' })).toBe(true);
    expect(canAccessCustomerRecord(salesScope, { id: 'c2', accountManagerEmployeeId: 'emp-sales-1' })).toBe(true);
    expect(canAccessCustomerRecord(salesScope, { id: 'cust-lead-converted' })).toBe(true);
    expect(canAccessCustomerRecord(salesScope, { id: 'cust-foreign', createdBy: 'other-user' })).toBe(false);

    const acctScope = makeScope({
      roleCodes: ['accountant'],
      isAccountant: true,
      canViewFinance: true,
      canViewTaxIdentity: true,
    });
    expect(canAccessCustomerRecord(acctScope, { id: 'any-cust' })).toBe(true);
  });

  it('masks GSTIN, PAN, and business registration details when tax identity view is restricted', () => {
    const sampleCustomer: CustomerItem = {
      id: 'cust-1',
      customerCode: 'CUST-0001',
      companyName: 'Apex Mall Pvt Ltd',
      customerType: 'shopping_mall',
      gstin: '24AABCA1234M1Z2',
      pan: 'AABCA1234M',
      businessRegDetails: 'CIN-U45200GJ2020PTC112233',
      primaryPhone: '9898011223',
      email: 'ops@apexmall.in',
      city: 'Ahmedabad',
      state: 'Gujarat',
      isActive: true,
      sitesCount: 2,
      elevatorsCount: 6,
      createdAt: new Date().toISOString(),
    };

    const maskedScope = makeScope({ canViewTaxIdentity: false });
    const masked = maskCustomerItem(maskedScope, sampleCustomer);
    expect(masked.gstin).toBe('****M1Z2');
    expect(masked.pan).toBe('****34M');
    expect(masked.businessRegDetails).toBe('RESTRICTED');

    const fullScope = makeScope({ canViewTaxIdentity: true });
    const unmasked = maskCustomerItem(fullScope, sampleCustomer);
    expect(unmasked.gstin).toBe('24AABCA1234M1Z2');
    expect(unmasked.pan).toBe('AABCA1234M');
  });

  it('verifies Customer Management RBAC permission catalog & role assignments', () => {
    const codes = new Set(PERMISSION_CATALOG.map((p) => p.code));
    for (const perm of [
      'customers.read',
      'customers.create',
      'customers.update',
      'customers.delete',
      'customers.restore',
      'customers.bulk',
      'customers.settings.manage',
      'customer_contacts.read',
      'customer_contacts.manage',
      'customer_documents.read',
      'customer_documents.manage',
      'customer_finance.read',
      'sites.delete',
      'elevators.delete',
    ]) {
      expect(codes.has(perm)).toBe(true);
    }

    const techRole = INITIAL_ROLES.find((r) => r.code === 'technician');
    expect(techRole?.permissionCodes).toContain('customers.read');
    expect(techRole?.permissionCodes).not.toContain('customers.delete');
    expect(techRole?.permissionCodes).not.toContain('customer_finance.read');

    const acctRole = INITIAL_ROLES.find((r) => r.code === 'accountant');
    expect(acctRole?.permissionCodes).toContain('customer_finance.read');
    expect(acctRole?.permissionCodes).not.toContain('customers.delete');

    const sysAdminRole = INITIAL_ROLES.find((r) => r.code === 'system_admin');
    expect(sysAdminRole?.permissionCodes).toContain('customers.settings.manage');
    expect(sysAdminRole?.permissionCodes).toContain('customers.bulk');
  });
});
