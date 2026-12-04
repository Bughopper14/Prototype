/** Centered page loading indicator rendered inside the CRM workspace without hiding the shell. */
export function CrmPageLoading({label = 'Loading...'}: {label?: string}) {
  return (
    <>
      <div className="loading-strip" />
      <div className="crm-page-loading" role="status" aria-live="polite">
        <div className="crm-page-spinner" />
        <span>{label}</span>
      </div>
    </>
  );
}
