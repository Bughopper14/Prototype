/** Loads the saved Pre-Analysis, keeps its numbers in step with the application, reports changes upward and saves. */
import {useRef, useState, useEffect} from 'react';
import {PA_FAP_FIELDS, type PaFapField} from '@liugong/shared';
import {api} from '@/shared/lib/api';
import {ensureProjectGroups} from '@/modules/crm/preanalysis/lib/projects';
import {withStoredDates} from '@/modules/crm/preanalysis/lib/defaults';
import type {PreAnalysisData, PreAnalysisFormProps} from '@/modules/crm/preanalysis/lib/types';
import type {PreAnalysisDataState} from '@/modules/crm/preanalysis/hooks/usePreAnalysisData';

type FapValues = Partial<Record<PaFapField, string>>;
const fapValuesOf = (form: PreAnalysisData): FapValues => Object.fromEntries(PA_FAP_FIELDS.map(key => [key, form[key]]));

export function usePreAnalysisPersistence(
  props: PreAnalysisFormProps,
  {setData, data}: PreAnalysisDataState,
) {
  // The version of the form that was loaded: the server refuses a save when someone else changed the form since
  const versionRef = useRef<string | null>(null);
  // The fields that follow the FAP, as they were loaded: one the user did not change is not sent, so a newer value of the FAP is never written over
  const fapRef = useRef<FapValues>({});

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
          raw.currentProjects = ensureProjectGroups(raw.currentProjects);
          raw.historyProjects = ensureProjectGroups(raw.historyProjects);
          raw.investmentProjectPlans = ensureProjectGroups(raw.investmentProjectPlans);
          fapRef.current = fapValuesOf(raw);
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

  /** Saves the form; false when the save was refused (a print then stops). */
  const saveData = async (): Promise<boolean> => {
    setSaving(true);
    setSaveError('');
    props.onSavingChange?.(true);
    try {
      const untouched = PA_FAP_FIELDS.filter(key => key in fapRef.current && data[key] === fapRef.current[key]);
      const body: Partial<PreAnalysisData> = {...data};
      for (const key of untouched) delete body[key];
      const version = versionRef.current ? `?version=${encodeURIComponent(versionRef.current)}` : '';
      const json = await api(`/applications/${props.applicationId}/pre-analysis${version}`, 'PUT', body);
      if (json && json.success) {
        versionRef.current = json.version ?? versionRef.current;
        // the fields that follow the FAP show what is stored now, unless the user typed in one while the form was being saved
        if (json.data) {
          const stored = fapValuesOf(json.data);
          fapRef.current = stored;
          setData(prev => ({...prev, ...Object.fromEntries(PA_FAP_FIELDS.filter(key => prev[key] === data[key]).map(key => [key, stored[key]]))}));
        }
        // the server names the QA file (PREANALYSIS_QA_<application number>_NNN): the card shows that name, not the one picked
        const storedName = json.data?.qaDocumentName;
        if (typeof storedName === 'string') setData(prev => (prev.qaDocumentName === storedName ? prev : {...prev, qaDocumentName: storedName}));
        setData(prev => (prev.signatories?.length ? {...prev, signatories: withStoredDates(prev.signatories, json.data?.signatories)} : prev));
        setSaveStatus('saved');
        props.notify?.('Changes saved successfully');
        props.onSaved?.();
        setTimeout(() => setSaveStatus('idle'), 3000);
        return true;
      }
      setSaveStatus('error');
      setSaveError('Failed to save the Pre-Analysis.');
    } catch (e: any) {
      setSaveStatus('error');
      setSaveError(e?.message || 'Failed to save the Pre-Analysis.');
    } finally {
      setSaving(false);
      props.onSavingChange?.(false);
    }
    return false;
  };

  const handleSave = async () => {
    await saveData();
  };

  /** The stored form is on screen: before that a save would write the blank form over it. */
  const isLoaded = () => versionRef.current !== null;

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

  return {saveStatus, saveError, handleSave, saveData, isLoaded, saving, generateNumber, locked};
}

