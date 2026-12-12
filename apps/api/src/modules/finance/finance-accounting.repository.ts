import { and, desc, eq, gte, inArray, lte, sql, type SQL } from 'drizzle-orm';
import type {
  CreateAccountTransferInput,
  CreateFinanceAccountInput,
  CreateJournalEntryInput,
  FinanceAccountItem,
  JournalEntryItem,
  JournalStatus,
  VoucherType,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  financeAccountGroups,
  financeAccounts,
  financeBankReconciliationLines,
  financeBankReconciliations,
  financeJournalEntries,
  financeJournalLines,
} from '../../db/schema/index.js';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import { ensureFinanceSeedDefaults } from './finance-seed.helper.js';
import {
  fromPaise,
  generateNextFinanceSequenceNumber,
  getFinancialYearForDate,
  maskBankAccountNumber,
  round2,
  toPaise,
} from './finance.utils.js';

/**
 * Statuses that count towards balances. A reversed entry stays in the books next to its reversal entry;
 * leaving it out would count the reversal alone and move the balance twice.
 */
export const LEDGER_JOURNAL_STATUSES: JournalStatus[] = ['posted', 'reversed'];

export const financeAccountingRepository = {
  async listAccountGroups() {
    await ensureFinanceSeedDefaults();
    const db = getDb();
    return db.select().from(financeAccountGroups).orderBy(financeAccountGroups.code);
  },

  async listAccounts(revealBankDetails: boolean): Promise<FinanceAccountItem[]> {
    await ensureFinanceSeedDefaults();
    const db = getDb();
    const accounts = await db.select().from(financeAccounts).orderBy(financeAccounts.code);
    const postedLines = await db
      .select({
        accountId: financeJournalLines.accountId,
        debitAmount: financeJournalLines.debitAmount,
        creditAmount: financeJournalLines.creditAmount,
      })
      .from(financeJournalLines)
      .innerJoin(
        financeJournalEntries,
        eq(financeJournalLines.journalEntryId, financeJournalEntries.id),
      )
      .where(inArray(financeJournalEntries.status, LEDGER_JOURNAL_STATUSES));

    const debitByAcc = new Map<string, number>();
    const creditByAcc = new Map<string, number>();
    for (const line of postedLines) {
      debitByAcc.set(
        line.accountId,
        round2((debitByAcc.get(line.accountId) ?? 0) + Number(line.debitAmount)),
      );
      creditByAcc.set(
        line.accountId,
        round2((creditByAcc.get(line.accountId) ?? 0) + Number(line.creditAmount)),
      );
    }

    return accounts.map((acc) => {
      const opening = Number(acc.openingBalance);
      const d = debitByAcc.get(acc.id) ?? 0;
      const c = creditByAcc.get(acc.id) ?? 0;
      const isCreditNormal = ['liabilities', 'capital_equity', 'income'].includes(acc.groupType);
      const signedOpening =
        acc.openingBalanceType === 'credit'
          ? isCreditNormal
            ? opening
            : -opening
          : isCreditNormal
            ? -opening
            : opening;
      const net = isCreditNormal ? c - d : d - c;
      return {
        id: acc.id,
        code: acc.code,
        name: acc.name,
        groupType: acc.groupType as FinanceAccountItem['groupType'],
        accountNature: acc.accountNature as FinanceAccountItem['accountNature'],
        bankName: acc.bankName,
        maskedAccountNumber: maskBankAccountNumber(acc.accountNumber, revealBankDetails),
        ifscCode: revealBankDetails ? acc.ifscCode : acc.ifscCode ? `${acc.ifscCode.slice(0, 4)}XXXX` : null,
        branchName: acc.branchName,
        openingBalance: acc.openingBalance,
        openingBalanceType: acc.openingBalanceType as 'debit' | 'credit',
        currentBalance: round2(signedOpening + net),
        isSystem: acc.isSystem,
        isActive: acc.isActive,
      };
    });
  },

  async createAccount(input: CreateFinanceAccountInput, actorUserId: string) {
    await ensureFinanceSeedDefaults();
    const db = getDb();
    const [group] = await db
      .select()
      .from(financeAccountGroups)
      .where(eq(financeAccountGroups.groupType, input.groupType))
      .limit(1);

    const [created] = await db
      .insert(financeAccounts)
      .values({
        code: input.code,
        name: input.name,
        groupId: group?.id ?? null,
        groupType: input.groupType,
        accountNature: input.accountNature,
        bankName: input.bankName?.trim() || null,
        accountNumber: input.accountNumber?.trim() || null,
        ifscCode: input.ifscCode?.trim() || null,
        branchName: input.branchName?.trim() || null,
        openingBalance: input.openingBalance.toFixed(2),
        openingBalanceType: input.openingBalanceType,
        isSystem: false,
        isActive: input.isActive,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    return created;
  },

  async createInternalTransfer(input: CreateAccountTransferInput, actorUserId: string) {
    if (input.fromAccountId === input.toAccountId) {
      throw new BadRequestError('Source and destination accounts cannot be the same');
    }
    const settings = await ensureFinanceSeedDefaults();
    const db = getDb();
    return db.transaction(async (tx) => {
      const [fromAcc] = await tx
        .select()
        .from(financeAccounts)
        .where(eq(financeAccounts.id, input.fromAccountId))
        .limit(1);
      const [toAcc] = await tx
        .select()
        .from(financeAccounts)
        .where(eq(financeAccounts.id, input.toAccountId))
        .limit(1);
      if (!fromAcc || !toAcc) throw new NotFoundError('Cash or Bank account not found');

      const voucherNumber = await generateNextFinanceSequenceNumber(
        tx,
        'finance_journal_entries',
        'voucher_number',
        settings.journalVoucherPrefix,
        73031,
      );
      const totalAmount = round2(input.amount + (input.bankCharges ?? 0));
      const fy = getFinancialYearForDate(input.transferDate, settings.financialYearStartMonth);

      const [entry] = await tx
        .insert(financeJournalEntries)
        .values({
          voucherNumber,
          voucherType: 'contra',
          entryDate: input.transferDate,
          financialYear: fy,
          narration: `Internal Contra Transfer: ${fromAcc.name} -> ${toAcc.name}${input.referenceNo ? ` (${input.referenceNo})` : ''}`,
          totalDebit: totalAmount.toFixed(2),
          totalCredit: totalAmount.toFixed(2),
          status: 'posted',
          sourceModule: 'cash_bank',
          sourceEntityType: 'contra_transfer',
          postedBy: actorUserId,
          postedAt: new Date(),
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      if (!entry) throw new BadRequestError('Failed to create contra transfer journal');

      const lines: Array<typeof financeJournalLines.$inferInsert> = [
        {
          journalEntryId: entry.id,
          accountId: toAcc.id,
          debitAmount: input.amount.toFixed(2),
          creditAmount: '0.00',
          description: input.notes?.trim() || `Transfer in from ${fromAcc.name}`,
        },
        {
          journalEntryId: entry.id,
          accountId: fromAcc.id,
          debitAmount: '0.00',
          creditAmount: totalAmount.toFixed(2),
          description: input.notes?.trim() || `Transfer out to ${toAcc.name}`,
        },
      ];

      if ((input.bankCharges ?? 0) > 0) {
        const [bankChargeAcc] = await tx
          .select()
          .from(financeAccounts)
          .where(eq(financeAccounts.code, '6001'))
          .limit(1);
        if (bankChargeAcc) {
          lines.push({
            journalEntryId: entry.id,
            accountId: bankChargeAcc.id,
            debitAmount: (input.bankCharges ?? 0).toFixed(2),
            creditAmount: '0.00',
            description: 'Bank transfer charges',
          });
        }
      }

      await tx.insert(financeJournalLines).values(lines);
      return entry;
    });
  },

  async listJournalEntries(status?: string): Promise<JournalEntryItem[]> {
    const db = getDb();
    const conds: SQL[] = [];
    if (status && status !== 'all') conds.push(eq(financeJournalEntries.status, status));
    const rows = await db
      .select()
      .from(financeJournalEntries)
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(desc(financeJournalEntries.entryDate), desc(financeJournalEntries.createdAt))
      .limit(200);
    return rows.map((r) => ({
      id: r.id,
      voucherNumber: r.voucherNumber,
      voucherType: r.voucherType as VoucherType,
      entryDate: r.entryDate,
      narration: r.narration,
      totalDebit: r.totalDebit,
      totalCredit: r.totalCredit,
      status: r.status as JournalStatus,
      sourceModule: r.sourceModule,
      sourceEntityType: r.sourceEntityType,
      sourceEntityId: r.sourceEntityId,
      createdAt: r.createdAt.toISOString(),
    }));
  },

  async createJournalEntry(
    input: CreateJournalEntryInput,
    actorUserId: string,
    idempotencyKey?: string,
  ) {
    let totalDebitPaise = 0;
    let totalCreditPaise = 0;

    for (const line of input.lines) {
      const d = toPaise(line.debitAmount);
      const c = toPaise(line.creditAmount);
      if (d < 0 || c < 0) throw new BadRequestError('Journal amounts cannot be negative');
      if (d === 0 && c === 0) throw new BadRequestError('Each journal line must have debit or credit');
      if (d > 0 && c > 0) throw new BadRequestError('A journal line cannot have both debit and credit');
      totalDebitPaise += d;
      totalCreditPaise += c;
    }

    if (totalDebitPaise <= 0 || totalDebitPaise !== totalCreditPaise) {
      throw new BadRequestError(
        `Double-entry imbalance: Total Debit (${fromPaise(totalDebitPaise).toFixed(2)}) must equal Total Credit (${fromPaise(totalCreditPaise).toFixed(2)})`,
      );
    }

    const settings = await ensureFinanceSeedDefaults();
    const db = getDb();
    return db.transaction(async (tx) => {
      if (idempotencyKey) {
        const [existingIdem] = await tx
          .select()
          .from(financeJournalEntries)
          .where(eq(financeJournalEntries.idempotencyKey, idempotencyKey))
          .limit(1);
        if (existingIdem) return existingIdem;
      }

      const voucherNumber = await generateNextFinanceSequenceNumber(
        tx,
        'finance_journal_entries',
        'voucher_number',
        settings.journalVoucherPrefix,
        73031,
      );
      const fy = getFinancialYearForDate(input.entryDate, settings.financialYearStartMonth);
      const totalStr = fromPaise(totalDebitPaise).toFixed(2);
      const status: JournalStatus = input.postImmediately ? 'posted' : 'draft';

      const [entry] = await tx
        .insert(financeJournalEntries)
        .values({
          voucherNumber,
          voucherType: input.voucherType,
          entryDate: input.entryDate,
          financialYear: fy,
          narration: input.narration,
          totalDebit: totalStr,
          totalCredit: totalStr,
          status,
          sourceModule: 'manual',
          idempotencyKey: idempotencyKey || null,
          postedBy: status === 'posted' ? actorUserId : null,
          postedAt: status === 'posted' ? new Date() : null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      if (!entry) throw new BadRequestError('Failed to create journal entry');

      await tx.insert(financeJournalLines).values(
        input.lines.map((l) => ({
          journalEntryId: entry.id,
          accountId: l.accountId,
          debitAmount: l.debitAmount.toFixed(2),
          creditAmount: l.creditAmount.toFixed(2),
          description: l.description?.trim() || null,
        })),
      );

      return entry;
    });
  },

  async postJournalEntry(id: string, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [entry] = await tx
        .select()
        .from(financeJournalEntries)
        .where(eq(financeJournalEntries.id, id))
        .for('update')
        .limit(1);
      if (!entry) throw new NotFoundError('Journal entry not found');
      if (entry.status === 'posted') return entry; // Idempotent post
      if (entry.status === 'reversed') {
        throw new ConflictError('Reversed journal entries cannot be re-posted');
      }

      const lines = await tx
        .select()
        .from(financeJournalLines)
        .where(eq(financeJournalLines.journalEntryId, id));
      const dPaise = lines.reduce((acc, l) => acc + toPaise(l.debitAmount), 0);
      const cPaise = lines.reduce((acc, l) => acc + toPaise(l.creditAmount), 0);
      if (dPaise <= 0 || dPaise !== cPaise) {
        throw new BadRequestError('Journal entry cannot be posted because debit != credit');
      }

      const [updated] = await tx
        .update(financeJournalEntries)
        .set({
          status: 'posted',
          postedBy: actorUserId,
          postedAt: new Date(),
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(financeJournalEntries.id, id))
        .returning();
      return updated;
    });
  },

  async reverseJournalEntry(id: string, reason: string, actorUserId: string) {
    if (!reason || reason.trim().length < 3) {
      throw new BadRequestError('Reversal reason is required');
    }
    const settings = await ensureFinanceSeedDefaults();
    const db = getDb();
    return db.transaction(async (tx) => {
      const [orig] = await tx
        .select()
        .from(financeJournalEntries)
        .where(eq(financeJournalEntries.id, id))
        .for('update')
        .limit(1);
      if (!orig) throw new NotFoundError('Journal entry not found');
      if (orig.status !== 'posted') {
        throw new ConflictError(`Only posted entries can be reversed (current: '${orig.status}')`);
      }

      const origLines = await tx
        .select()
        .from(financeJournalLines)
        .where(eq(financeJournalLines.journalEntryId, id));

      const reversalVoucher = await generateNextFinanceSequenceNumber(
        tx,
        'finance_journal_entries',
        'voucher_number',
        settings.journalVoucherPrefix,
        73031,
      );
      const todayStr = new Date().toISOString().slice(0, 10);

      await tx
        .update(financeJournalEntries)
        .set({
          status: 'reversed',
          reversalReason: reason.trim(),
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(financeJournalEntries.id, id));

      const [rev] = await tx
        .insert(financeJournalEntries)
        .values({
          voucherNumber: reversalVoucher,
          voucherType: orig.voucherType,
          entryDate: todayStr,
          financialYear: orig.financialYear,
          narration: `REVERSAL of ${orig.voucherNumber}: ${reason.trim()}`,
          totalDebit: orig.totalCredit,
          totalCredit: orig.totalDebit,
          status: 'posted',
          sourceModule: orig.sourceModule,
          sourceEntityType: 'journal_reversal',
          reversedOfJournalId: orig.id,
          postedBy: actorUserId,
          postedAt: new Date(),
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      if (!rev) throw new BadRequestError('Failed to create reversal journal entry');

      await tx.insert(financeJournalLines).values(
        origLines.map((l) => ({
          journalEntryId: rev.id,
          accountId: l.accountId,
          customerId: l.customerId,
          supplierId: l.supplierId,
          debitAmount: l.creditAmount,
          creditAmount: l.debitAmount,
          description: `Reversal: ${l.description || orig.voucherNumber}`,
        })),
      );

      return rev;
    });
  },

  async getTrialBalance(fromDate?: string, toDate?: string) {
    await ensureFinanceSeedDefaults();
    const db = getDb();
    const accounts = await db.select().from(financeAccounts).orderBy(financeAccounts.code);
    const conds: SQL[] = [inArray(financeJournalEntries.status, LEDGER_JOURNAL_STATUSES)];
    if (fromDate) conds.push(gte(financeJournalEntries.entryDate, fromDate));
    if (toDate) conds.push(lte(financeJournalEntries.entryDate, toDate));

    const lines = await db
      .select({
        accountId: financeJournalLines.accountId,
        debitAmount: financeJournalLines.debitAmount,
        creditAmount: financeJournalLines.creditAmount,
      })
      .from(financeJournalLines)
      .innerJoin(
        financeJournalEntries,
        eq(financeJournalLines.journalEntryId, financeJournalEntries.id),
      )
      .where(and(...conds));

    const debMap = new Map<string, number>();
    const credMap = new Map<string, number>();
    for (const l of lines) {
      debMap.set(l.accountId, round2((debMap.get(l.accountId) ?? 0) + Number(l.debitAmount)));
      credMap.set(l.accountId, round2((credMap.get(l.accountId) ?? 0) + Number(l.creditAmount)));
    }

    const rows = accounts.map((a) => {
      const openingD = a.openingBalanceType === 'debit' ? Number(a.openingBalance) : 0;
      const openingC = a.openingBalanceType === 'credit' ? Number(a.openingBalance) : 0;
      const totalDebit = round2(openingD + (debMap.get(a.id) ?? 0));
      const totalCredit = round2(openingC + (credMap.get(a.id) ?? 0));
      const net = round2(totalDebit - totalCredit);
      return {
        accountId: a.id,
        code: a.code,
        name: a.name,
        groupType: a.groupType,
        debitBalance: net > 0 ? net : 0,
        creditBalance: net < 0 ? Math.abs(net) : 0,
      };
    });

    return {
      rows,
      totalDebit: round2(rows.reduce((s, r) => s + r.debitBalance, 0)),
      totalCredit: round2(rows.reduce((s, r) => s + r.creditBalance, 0)),
    };
  },

  async getAccountLedger(accountId: string, fromDate?: string, toDate?: string) {
    const db = getDb();
    const [acc] = await db
      .select()
      .from(financeAccounts)
      .where(eq(financeAccounts.id, accountId))
      .limit(1);
    if (!acc) throw new NotFoundError('Ledger account not found');

    const conds: SQL[] = [
      eq(financeJournalLines.accountId, accountId),
      inArray(financeJournalEntries.status, LEDGER_JOURNAL_STATUSES),
    ];
    if (fromDate) conds.push(gte(financeJournalEntries.entryDate, fromDate));
    if (toDate) conds.push(lte(financeJournalEntries.entryDate, toDate));

    const rows = await db
      .select({
        id: financeJournalLines.id,
        entryDate: financeJournalEntries.entryDate,
        voucherNumber: financeJournalEntries.voucherNumber,
        voucherType: financeJournalEntries.voucherType,
        narration: financeJournalEntries.narration,
        description: financeJournalLines.description,
        debitAmount: financeJournalLines.debitAmount,
        creditAmount: financeJournalLines.creditAmount,
      })
      .from(financeJournalLines)
      .innerJoin(
        financeJournalEntries,
        eq(financeJournalLines.journalEntryId, financeJournalEntries.id),
      )
      .where(and(...conds))
      .orderBy(financeJournalEntries.entryDate, financeJournalEntries.voucherNumber);

    let running = Number(acc.openingBalance);
    return {
      accountName: acc.name,
      accountCode: acc.code,
      openingBalance: running,
      entries: rows.map((r) => {
        running = round2(running + Number(r.debitAmount) - Number(r.creditAmount));
        return { ...r, runningBalance: running };
      }),
      closingBalance: running,
    };
  },

  // ---------------- Phase 6: Bank Reconciliation ----------------
  async listReconciliations() {
    const db = getDb();
    return db
      .select({
        id: financeBankReconciliations.id,
        reconciliationNumber: financeBankReconciliations.reconciliationNumber,
        accountId: financeBankReconciliations.accountId,
        accountName: financeAccounts.name,
        statementFromDate: financeBankReconciliations.statementFromDate,
        statementToDate: financeBankReconciliations.statementToDate,
        statementClosingBalance: financeBankReconciliations.statementClosingBalance,
        status: financeBankReconciliations.status,
        reconciledAt: financeBankReconciliations.reconciledAt,
      })
      .from(financeBankReconciliations)
      .innerJoin(financeAccounts, eq(financeBankReconciliations.accountId, financeAccounts.id))
      .orderBy(desc(financeBankReconciliations.createdAt));
  },

  async createBankReconciliation(
    input: {
      accountId: string;
      statementFromDate: string;
      statementToDate: string;
      statementClosingBalance: number;
      notes?: string;
      lines: Array<{
        txnDate: string;
        referenceNo?: string;
        description: string;
        debitAmount: number;
        creditAmount: number;
      }>;
    },
    actorUserId: string,
  ) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const reconciliationNumber = await generateNextFinanceSequenceNumber(
        tx,
        'finance_bank_reconciliations',
        'reconciliation_number',
        'BRS-',
        73041,
      );
      const [rec] = await tx
        .insert(financeBankReconciliations)
        .values({
          reconciliationNumber,
          accountId: input.accountId,
          statementFromDate: input.statementFromDate,
          statementToDate: input.statementToDate,
          statementClosingBalance: input.statementClosingBalance.toFixed(2),
          status: 'in_progress',
          notes: input.notes || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      if (!rec) throw new BadRequestError('Failed to create bank reconciliation');

      const seenSigs = new Set<string>();
      const preparedLines = input.lines.map((l) => {
        const sig = `${l.txnDate}|${l.referenceNo ?? ''}|${l.debitAmount.toFixed(2)}|${l.creditAmount.toFixed(2)}`;
        const isDup = seenSigs.has(sig);
        seenSigs.add(sig);
        return {
          reconciliationId: rec.id,
          txnDate: l.txnDate,
          referenceNo: l.referenceNo || null,
          description: isDup ? `[DUPLICATE CHECK] ${l.description}` : l.description,
          debitAmount: l.debitAmount.toFixed(2),
          creditAmount: l.creditAmount.toFixed(2),
          isMatched: false,
          duplicateSignature: sig,
        };
      });

      if (preparedLines.length > 0) {
        await tx.insert(financeBankReconciliationLines).values(preparedLines);
      }

      return rec;
    });
  },

  async getReconciliationLines(reconciliationId: string) {
    const db = getDb();
    return db
      .select()
      .from(financeBankReconciliationLines)
      .where(eq(financeBankReconciliationLines.reconciliationId, reconciliationId))
      .orderBy(financeBankReconciliationLines.txnDate);
  },

  async matchReconciliationLine(
    lineId: string,
    matchedJournalEntryId: string | null,
    actorUserId: string,
  ) {
    const db = getDb();
    const [updated] = await db
      .update(financeBankReconciliationLines)
      .set({
        isMatched: Boolean(matchedJournalEntryId),
        matchedJournalEntryId,
      })
      .where(eq(financeBankReconciliationLines.id, lineId))
      .returning();
    if (!updated) throw new NotFoundError('Statement line not found');

    const [unmatchedCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(financeBankReconciliationLines)
      .where(
        and(
          eq(financeBankReconciliationLines.reconciliationId, updated.reconciliationId),
          eq(financeBankReconciliationLines.isMatched, false),
        ),
      );

    if ((unmatchedCount?.count ?? 0) === 0) {
      await db
        .update(financeBankReconciliations)
        .set({
          status: 'reconciled',
          reconciledBy: actorUserId,
          reconciledAt: new Date(),
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(financeBankReconciliations.id, updated.reconciliationId));
    }

    return updated;
  },
};
