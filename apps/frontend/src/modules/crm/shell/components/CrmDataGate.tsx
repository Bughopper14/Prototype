import {ErrorPage} from '@/shared/ui/ErrorPage';
import type {ReactNode} from 'react';
import {CrmPageLoading} from './CrmPageLoading';
import {useCrm} from './CrmProvider';

/**
 * Around a page that shows the shared data of CrmProvider: while that data was never loaded the page would only be empty, so the error screen
 * takes its place. When a later reload fails the page stays, with the data it has and the banner of the shell.
 * `ready`: the part this page needs is there although something else could not be loaded.
 */
export function CrmDataGate({ready = false, children}: {ready?: boolean; children: ReactNode}) {
  const {firstLoadError, loading, reload} = useCrm();
  if (!firstLoadError || ready) return <>{children}</>;
  if (loading) return <CrmPageLoading />;
  return <ErrorPage error={firstLoadError} onRetry={reload} />;
}
