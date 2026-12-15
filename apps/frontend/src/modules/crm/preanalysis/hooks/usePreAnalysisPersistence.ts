/** Loads the saved Pre-Analysis, keeps its numbers in step with the application, reports changes upward and saves. */
import {useRef, useState, useEffect} from 'react';
import {api} from '@/shared/lib/api';
import {getTodaySignatureDate} from '@/modules/crm/preanalysis/lib/defaults';
import {ensureProjectGroups} from '@/modules/crm/preanalysis/lib/projects';
import type {PreAnalysisFormProps} from '@/modules/crm/preanalysis/lib/types';
import type {PreAnalysisDataState} from '@/modules/crm/preanalysis/hooks/usePreAnalysisData';

export function usePreAnalysisPersistence(
  props: PreAnalysisFormProps,
  {setData, data}: PreAnalysisDataState,
) {
  // The version of the form that was loaded: the server refuses a save when someone else changed the form since
  const versionRef = useRef<string | null>(null);

  const [saving, setSaving] = useState(false);
  // The stage was submitted or approved: the form is shown but cannot be changed (the server refuses a save, 409)
  const [locked, setLocked] = useState(false);

  const [saveStatus, setSaveStatus] = useState<'idle' | 'saved' | 'error'>('idle');
  /** why the last save was refused (the server's message, e.g. "Equity cannot be negative."), shown in red beside the Save button */
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    if (!props.applicationId || props.applicationId === 'new' || props.isNew) return;
    let isMounted = true;
    api(`/applications/${props.applicationId}/pre-analysis`)
      .then(res => {
        if (isMounted && res && res.success && res.data) {
          const raw = res.data;
          versionRef.current = res.version ?? null;
          setLocked(Boolean(res.locked));
          // The saved signature date stays, so the printed form matches what the document comparison reads; today only when none was saved yet
          if (!res.locked && !raw.signatureDate) raw.signatureDate = getTodaySignatureDate();
          raw.currentProjects = ensureProjectGroups(raw.currentProjects);
          raw.historyProjects = ensureProjectGroups(raw.historyProjects);
          raw.investmentProjectPlans = ensureProjectGroups(raw.investmentProjectPlans);
          setData(prev => ({...prev, ...raw}));
        }
      })
      .catch(err => {
        console.warn('Failed to load pre-analysis data:', err);
      });
    return () => {
      isMounted = false;
    };
  }, [props.applicationId, props.isNew]);

  useEffect(() => {
    props.onChange?.(data);
  }, [data]);

  useEffect(() => {
    if (props.assignedPreAnalysisNo) {
      const assigned = props.assignedPreAnalysisNo;
      setData(prev => ({...prev, preAnalysisNo: assigned}));
    }
  }, [props.assignedPreAnalysisNo]);

  useEffect(() => {
    if (props.application?.fapNumber) {
      setData(prev => {
        if (prev.fapNumber !== props.application.fapNumber) {
          return {...prev, fapNumber: props.application.fapNumber};
        }
        return prev;
      });
    }
  }, [props.application?.fapNumber]);

  const handleSave = async () => {
    setSaving(true);
    setSaveError('');
    props.onSavingChange?.(true);
    try {
      const version = versionRef.current ? `?version=${encodeURIComponent(versionRef.current)}` : '';
      const json = await api(`/applications/${props.applicationId}/pre-analysis${version}`, 'PUT', data);
      if (json && json.success) {
        versionRef.current = json.version ?? versionRef.current;
        // the server names the QA file (PREANALYSIS_QA_<application number>_NNN): the card shows that name, not the one picked
        const storedName = json.data?.qaDocumentName;
        if (typeof storedName === 'string') setData(prev => (prev.qaDocumentName === storedName ? prev : {...prev, qaDocumentName: storedName}));
        setSaveStatus('saved');
        props.notify?.('Changes saved successfully');
        props.onSaved?.();
        setTimeout(() => setSaveStatus('idle'), 3000);
      } else {
        setSaveStatus('error');
        setSaveError('Failed to save the Pre-Analysis.');
      }
    } catch (e: any) {
      setSaveStatus('error');
      setSaveError(e?.message || 'Failed to save the Pre-Analysis.');
    } finally {
      setSaving(false);
      props.onSavingChange?.(false);
    }
  };

  useEffect(() => {
    if (props.registerSave) {
      props.registerSave(handleSave);
    }
  });

  /** Makes the Pre-Analysis number (only when asked; opening or saving the form does not make one). */
  const generateNumber = async () => {
    try {
      const json = await api(`/applications/${props.applicationId}/pre-analysis-number`, 'POST', {});
      if (json?.success) {
        versionRef.current = json.version ?? versionRef.current;
        setData(prev => ({...prev, preAnalysisNo: json.data.preAnalysisNo}));
        props.notify?.(`Pre-Analysis number ${json.data.preAnalysisNo} generated`);
      }
    } catch (e: any) {
      props.notify?.(e?.message || 'Could not generate the Pre-Analysis number');
    }
  };

  return {saveStatus, saveError, handleSave, saving, generateNumber, locked};
}

