/** Section 3 of the document: customer and group background. */
import {formatPreviewDate} from '@/modules/crm/preanalysis/components/preview/GeneralInfoPreview';
import {renderRichHtml} from '@/modules/crm/preanalysis/components/RichHtml';
import {PreviewSectionTitle} from '@/modules/crm/preanalysis/components/preview/PreviewSectionTitle';
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';

export function CustomerGroupPreview() {
  const {handlePreviewCellClick, data} = usePreAnalysisContext();
  // the UBOs that have something filled in, one line each: name (date of birth)
  const ubos = (Array.isArray(data.uboInfo) ? data.uboInfo : []).filter(u => u.name || u.dateOfBirth);
  return (
    <>
      <PreviewSectionTitle n={3} field="uboInfo">
        3. CUSTOMER & GROUP BACKGROUND
      </PreviewSectionTitle>
      <table style={{width: '100%', borderCollapse: 'collapse', fontSize: '9pt', marginBottom: '16px'}}>
        <tbody>
          <tr style={{borderBottom: '1px solid #e2e8f0'}}>
            <td style={{width: '26%', padding: '4px 6px', fontWeight: 700}}>
              UBO (Ultimate Beneficiary Owner)
            </td>
            <td
              id="preana-preview-cell-uboInfo"
              onClick={() => handlePreviewCellClick('uboInfo', 'sec3')}
              style={{width: '74%', padding: '4px 6px', cursor: 'pointer'}}
            >
              <div style={{display: 'flex', flexDirection: 'column', gap: '2px'}}>
                {ubos.map((u, i) => (
                  <div key={u.id || i} id={`preana-preview-cell-uboInfo-${i}-name`}>
                    {u.name || '-'}
                    {u.dateOfBirth ? ` (${formatPreviewDate(u.dateOfBirth)})` : ''}
                  </div>
                ))}
              </div>
            </td>
          </tr>
          <tr style={{borderBottom: '1px solid #e2e8f0'}}>
            <td style={{padding: '4px 6px', fontWeight: 700, verticalAlign: 'top'}}>Company Background</td>
            <td
              id="preana-preview-cell-companyBackground"
              onClick={() => handlePreviewCellClick('companyBackground', 'sec3')}
              style={{
                padding: '4px 6px',
                whiteSpace: 'pre-line',
                cursor: 'pointer',
                color: '#0f172a',
              }}
            >
              {renderRichHtml(data.companyBackground)}
            </td>
          </tr>
          {data.showUboInformation !== false && (
            <tr style={{borderBottom: '1px solid #e2e8f0'}}>
              <td
                colSpan={2}
                id="preana-preview-cell-uboInformation"
                onClick={() => handlePreviewCellClick('uboInformation', 'sec3')}
                style={{width: '100%', padding: '8px 10px', cursor: 'pointer'}}
              >
                <div style={{fontWeight: 700, fontSize: '9pt', color: '#1e3a8a', marginBottom: '6px'}}>
                  UBO Information (Group Shareholding Structure & Legal Profile)
                </div>
                {data.uboInformation && (
                  <div
                    style={{
                      fontSize: '8.5pt',
                      color: '#1e293b',
                      marginBottom: '10px',
                      lineHeight: 1.4,
                    }}
                  >
                    {renderRichHtml(data.uboInformation)}
                  </div>
                )}

              </td>
            </tr>
          )}
          <tr
            id="preana-preview-cell-milestones"
            onClick={() => handlePreviewCellClick('milestones', 'sec3')}
            style={{borderBottom: '1px solid #e2e8f0', cursor: 'pointer'}}
          >
            <td style={{padding: '4px 6px', fontWeight: 700}}>Company Milestones</td>
            <td style={{padding: '4px 6px'}}>
              <table style={{width: '100%', borderCollapse: 'collapse', fontSize: '8.5pt'}}>
                <thead>
                  <tr style={{background: '#f1f5f9'}}>
                    <th
                      style={{
                        width: '20%',
                        padding: '3px 6px',
                        textAlign: 'left',
                        border: '1px solid #cbd5e1',
                      }}
                    >
                      Year
                    </th>
                    <th style={{padding: '3px 6px', textAlign: 'left', border: '1px solid #cbd5e1'}}>
                      Milestone
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {(data.milestones || []).map((m, idx) => (
                    <tr key={idx}>
                      <td id={`preana-preview-cell-milestones-${idx}-year`} style={{padding: '3px 6px', border: '1px solid #e2e8f0', fontWeight: 600}}>
                        {m.year}
                      </td>
                      <td id={`preana-preview-cell-milestones-${idx}-text`} style={{padding: '3px 6px', border: '1px solid #e2e8f0'}}>
                        {m.milestone}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </td>
          </tr>
          <tr>
            <td style={{padding: '4px 6px', fontWeight: 700}}>Existing Finco Backup</td>
            <td
              id="preana-preview-cell-existingFincoBackup"
              onClick={() => handlePreviewCellClick('existingFincoBackup', 'sec3')}
              style={{padding: '4px 6px', cursor: 'pointer'}}
            >
              {renderRichHtml(data.existingFincoBackup)}
            </td>
          </tr>
        </tbody>
      </table>
    </>
  );
}
