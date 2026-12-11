/** Customer section 09: up to three fiscal years of financial statements, one year at a time. */
import {RatiosBar} from '@/modules/crm/applications/components/workspace/customer/financial/RatiosBar';
import {IncomeStatementFields} from '@/modules/crm/applications/components/workspace/customer/financial/IncomeStatementFields';
import {BalanceSheetFields} from '@/modules/crm/applications/components/workspace/customer/financial/BalanceSheetFields';
import {FiscalYearHeader} from '@/modules/crm/applications/components/workspace/customer/financial/FiscalYearHeader';
import {EmptyStatements} from '@/modules/crm/applications/components/workspace/customer/financial/EmptyStatements';
import {FiscalYearTabs} from '@/modules/crm/applications/components/workspace/customer/financial/FiscalYearTabs';
import {AuditedToggle} from '@/modules/crm/applications/components/workspace/customer/financial/AuditedToggle';
import {StatementsHeader} from '@/modules/crm/applications/components/workspace/customer/financial/StatementsHeader';
import {useRowsRules} from '@/shared/master-data';
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {
  byFiscalYear,
  editStatementRow,
  newFiscalYearRow,
  statementRatios,
} from '@/modules/crm/applications/lib/financial-statements';

export function FinancialStatementsCarousel() {
  const {draft, setDraft, canFinance, financialActiveIndex, setFinancialActiveIndex, handleTriggerFieldSync} =
    useWorkspace();
  const rows = draft.financialStatements || [];
  // how many fiscal years are allowed, and whether a year may repeat, are rules on Fiscal Year (Master Data > Business Rules)
  const {maxRows: ruleMaxRows, unique: uniqueYears} = useRowsRules('FAP-FORM.FINANCIAL-STATEMENTS.FISCAL-YEAR');
  const maxRows = ruleMaxRows ?? Number.POSITIVE_INFINITY;
  const currentIndex = Math.min(financialActiveIndex, Math.max(rows.length - 1, 0));

  const addFiscalYear = () => {
    if (rows.length >= maxRows) return;
    const added = newFiscalYearRow(rows);
    const nextRows = byFiscalYear([...rows, added]);
    setDraft({...draft, financialStatements: nextRows});
    setFinancialActiveIndex(nextRows.indexOf(added));
  };

  const removeFiscalYear = (index: number) => {
    const nextRows = rows.filter((_: any, j: number) => j !== index);
    setDraft({...draft, financialStatements: nextRows});
    setFinancialActiveIndex(Math.min(currentIndex, Math.max(nextRows.length - 1, 0)));
  };

  const updateField = (index: number, key: string, value: any) => {
    const updated = rows.map((r: any, j: number) => (j === index ? editStatementRow(r, key, value) : r));
    setDraft({...draft, financialStatements: updated});
  };

  const r = rows[currentIndex] || {};
  const {isBalanced, curRatio, debtEquity, netMargin} = statementRatios(r);

  return (
    <div className="financial-carousel-container">
      <StatementsHeader canFinance={canFinance} rows={rows} maxRows={maxRows} addFiscalYear={addFiscalYear} />

      {/* Global Audited Checkbox at top level outside 3 fiscal years */}
      <AuditedToggle
        draft={draft}
        setDraft={setDraft}
        canFinance={canFinance}
        handleTriggerFieldSync={handleTriggerFieldSync}
      />

      <FiscalYearTabs
        rows={rows}
        currentIndex={currentIndex}
        r={r}
        setFinancialActiveIndex={setFinancialActiveIndex}
      />

      {rows.length === 0 ? (
        <EmptyStatements canFinance={canFinance} addFiscalYear={addFiscalYear} />
      ) : (
        <div
          className="repeat"
          style={{background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '16px'}}
        >
          {/* Header of Active Year */}
          <FiscalYearHeader
            canFinance={canFinance}
            currentIndex={currentIndex}
            r={r}
            removeFiscalYear={removeFiscalYear}
            updateField={updateField}
            handleTriggerFieldSync={handleTriggerFieldSync}
            duplicateYear={uniqueYears && r.fiscalYear !== undefined && r.fiscalYear !== '' && rows.some((x: any, j: number) => j !== currentIndex && String(x.fiscalYear) === String(r.fiscalYear))}
          />

          {/* Inputs: 2-Column Responsive Grid (Neraca & Laba Rugi) */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
              gap: '20px',
              marginBottom: 20,
            }}
          >
            {/* Balance Sheet (Neraca) */}
            <BalanceSheetFields
              canFinance={canFinance}
              currentIndex={currentIndex}
              r={r}
              updateField={updateField}
              handleTriggerFieldSync={handleTriggerFieldSync}
            />

            {/* Income Statement (Laba Rugi) */}
            <IncomeStatementFields
              canFinance={canFinance}
              currentIndex={currentIndex}
              r={r}
              updateField={updateField}
              handleTriggerFieldSync={handleTriggerFieldSync}
            />
          </div>

          {/* Analysis & Ratios Bar (Gambar 2) */}
          <RatiosBar
            isBalanced={isBalanced}
            curRatio={curRatio}
            debtEquity={debtEquity}
            netMargin={netMargin}
          />
        </div>
      )}
    </div>
  );
}
