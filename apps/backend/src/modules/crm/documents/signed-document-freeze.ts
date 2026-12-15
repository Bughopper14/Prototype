import {Injectable} from '@nestjs/common';
import {screenOfForm} from '@liugong/shared';
import type {Actor} from '../../users/auth/session';
import {PA_DOCUMENT} from '../applications/constants';
import {FapComparisonService} from '../fap/fap-comparison.service';
import {FapFreezeRepository} from '../fap/fap-freeze.repository';
import {PaComparisonService} from '../preanalysis/comparison/pa-comparison.service';
import {PreAnalysisFreezeRepository} from '../preanalysis/pre-analysis-freeze.repository';
import {FAP_DOCUMENT_CODE} from './documents.repository';

/**
 * The signed documents that are compared with the system (the FAP and the Pre-analysis), in one place for both:
 * - an upload freezes the form the file is compared with (UPLOADED) in the transaction that saves the file, so a file is never saved without
 *   that snapshot and no form edit slips in between;
 * - a file that is replaced before it was submitted, or deleted, takes its comparison and its upload snapshot with it.
 */
@Injectable()
export class SignedDocumentFreeze {
  constructor(
    private readonly fapFreezes: FapFreezeRepository,
    private readonly paFreezes: PreAnalysisFreezeRepository,
    private readonly fapComparisons: FapComparisonService,
    private readonly paComparisons: PaComparisonService,
  ) {}

  /** True for a document that is compared with the system data (it has an upload snapshot). */
  isSigned(documentCode: string): boolean {
    return documentCode === FAP_DOCUMENT_CODE || documentCode === PA_DOCUMENT;
  }

  /** The upload snapshot of a new signed file, inside the save transaction `conn`. `detail` is the application detail (its workflow stages). */
  async freezeUpload(conn: any, documentCode: string, applicationId: string, detail: any, actor: Actor, fileId: string): Promise<void> {
    if (!this.isSigned(documentCode)) return;
    const pa = documentCode === PA_DOCUMENT;
    const stage = ((detail.workflow?.stages || []) as any[]).find(s => screenOfForm(s.formCode) === (pa ? 'PRE_ANALYSIS' : 'FAP'))?.code || detail.stage || '';
    if (pa) await this.paFreezes.freezeForUpload(conn, applicationId, stage, actor, fileId);
    else await this.fapFreezes.freeze(conn, applicationId, stage, actor, 'UPLOADED');
  }

  /** A signed file that is gone (replaced before it was submitted, or deleted): its comparison and its upload snapshot go with it. */
  async forget(fileId: string): Promise<void> {
    await this.fapComparisons.forget(fileId);
    await this.paComparisons.forget(fileId);
    await this.fapFreezes.dropUploaded(fileId);
    await this.paFreezes.dropUploaded(fileId);
  }
}
