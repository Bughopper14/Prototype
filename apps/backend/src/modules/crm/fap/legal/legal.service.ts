import crypto from 'node:crypto';
import {Injectable} from '@nestjs/common';
import {
  assertDeedSubmittable,
  canEditLegal,
  DEED_SECTION,
  deedIdentityFileError,
  deedMandatoryGaps,
  formatDeedMandatoryError,
  mergeLegal,
  saveSingleDeed,
  withStoredDeedTypes,
} from '@liugong/shared';
import {CrmDatabase} from '../../../../core/db/crm-database';
import {ensure, Problem} from '../../../../core/domain';
import {recordActivity} from '../../activity/activity-log';
import type {Actor} from '../../../users/auth/session';
import {ApplicationsService} from '../../applications/applications.service';
import {listRuleGaps} from '../../applications/workflow/business-rule-check';
import {loadAttachedRules} from '../../master-data/repositories/business-rules.repository';
import {LegalRepository} from './legal.repository';
import {userId} from '../../../../core/db/user-id';

const by = (actor: Actor) => userId(actor);

/** Legal tab: deeds with their stakeholders, and the plain submit of a deed (approvals come from the workflow). */
@Injectable()
export class LegalService {
  constructor(
    private readonly db: CrmDatabase,
    private readonly applications: ApplicationsService,
    private readonly legal: LegalRepository,
  ) {}

  /**
   * Validates the incoming deeds against the stored ones (shared mergeLegal: a deed in approval cannot change, dates in
   * order) and stores them. An approved deed is locked: it only changes after its stage or group is rejected.
   */
  private async store(id: string, previous: any, incoming: any, actor: Actor, closed: boolean, submitted = false) {
    ensure(incoming && typeof incoming === 'object' && !Array.isArray(incoming), 'The legal data is not valid.', 422);
    if (incoming.deeds !== undefined) {
      ensure(Array.isArray(incoming.deeds), 'The list of deeds must be an array.', 422);
      for (const d of incoming.deeds) {
        ensure(d && typeof d === 'object' && !Array.isArray(d), 'Every deed must be an object.', 422);
        if (!d.id) d.id = crypto.randomUUID();
      }
    }
    // a new deed is added until the FAP stage is submitted (a rejection of the stage opens it again)
    const known = new Set(((previous.deeds || []) as any[]).map(d => d.id));
    const adds = (incoming.deeds || []).some((d: any) => !known.has(d.id));
    ensure(!closed || !adds, 'The FAP stage is approved, so no new deed can be added.', 409, undefined, 'LOCKED');
    ensure(!submitted || !adds, 'The FAP stage is submitted, so no new deed can be added.', 409, undefined, 'LOCKED');
    // a submitted or approved deed stays as it is (it is not written again)
    const frozen: any[] = ((previous.deeds || []) as any[]).filter(d => d.frozen);
    const text = (key: string, v: any) => {
      const s = String(v ?? '').trim();
      return /date$/i.test(key) ? s.slice(0, 10) : key === 'type' ? s.toLowerCase() : s;
    };
    for (const old of frozen) {
      const next = incoming.deeds?.find((d: any) => d.id === old.id);
      ensure(incoming.deeds === undefined || next, 'A submitted or approved deed cannot be deleted.', 409, undefined, 'LOCKED');
      const changed =
        next &&
        ['type', 'deedNumber', 'deedDate', 'ministerialDecreeNumber', 'ministerialDecreeDate', 'documentId'].some(k =>
          k === 'documentId' && next[k] === undefined ? false : text(k, next[k]) !== text(k, old[k]),
        );
      ensure(!changed, 'A submitted or approved deed cannot be changed.', 409, undefined, 'LOCKED');
    }
    const merged = mergeLegal(previous, incoming);
    await this.db.transaction(async conn => {
      // inside the transaction: the deeds are locked, the save of an older view is refused and a deed submitted meanwhile counts as frozen too
      const locked = await this.legal.lockAndCheck(conn, id, incoming.revision, by(actor));
      const frozenIds = new Set([...frozen.map(d => d.id), ...locked]);
      // mergeLegal puts the stored copy in place of an approved deed: the save gets the deed as it was sent, so it can refuse a change of it (it writes none)
      const sent = new Map(((incoming.deeds || []) as any[]).map(d => [d.id, d]));
      const deeds = ((merged.deeds || []) as any[]).map(d => (frozenIds.has(d.id) && sent.has(d.id) ? sent.get(d.id) : d));
      await this.legal.save(conn, id, {...merged, deeds}, by(actor), frozenIds);
    });
    if ((incoming.deeds || []).some((d: any) => !known.has(d.id))) await this.applications.restartStageApproval(id, actor);
  }

  /** Whole legal tab (deeds and the stakeholders of the selected deed). */
  async saveDraft(id: string, body: any, actor: Actor) {
    const existing = await this.applications.detailOr404(id, actor);
    ensure(canEditLegal(actor, {}), 'This account cannot change deeds.', 403);
    const legal = structuredClone(body.legal || (body.deeds ? body : Array.isArray(body) ? {deeds: body} : {deeds: []}));
    if (body.stakeholders && Array.isArray(legal.deeds)) {
      const selected = legal.selectedDeedId || legal.deeds[0]?.id;
      const target = legal.deeds.find((d: any) => d.id === selected) || legal.deeds[0];
      if (target && !Array.isArray(target.stakeholders)) target.stakeholders = body.stakeholders;
    }
    // the rules read each deed type as it is stored (an empty type has the default, another type is refused)
    if (legal && typeof legal === 'object' && Array.isArray(legal.deeds)) legal.deeds = withStoredDeedTypes(legal.deeds);
    await this.applications.assertBusinessRules(existing, {...existing, legal}, 'LEGAL');
    await this.store(id, existing.legal || {deeds: []}, legal, actor, !!existing.fapStageApproved, !!existing.fapFormLocked);
    await this.applications.touchScreenStage(null, id, 'FAP', actor);
    return this.applications.recordFormChanges(id, existing, 'legal', actor);
  }

  /** One deed from the approval dialog. */
  async saveDeed(id: string, deedId: string, deed: any, actor: Actor) {
    const a = await this.applications.detailOr404(id, actor);
    const legal = a.legal || {deeds: []};
    ensure(canEditLegal(actor, {}), 'This account cannot change deeds.', 403);
    const next = saveSingleDeed(legal, deedId, deed);
    next.deeds = withStoredDeedTypes(next.deeds);
    await this.applications.assertBusinessRules(a, {...a, legal: next}, 'LEGAL');
    await this.store(id, legal, next, actor, !!a.fapStageApproved, !!a.fapFormLocked);
    await this.applications.touchScreenStage(null, id, 'FAP', actor);
    return this.applications.recordFormChanges(id, a, 'legal', actor, `Deed ${deed?.deedNumber || ''} saved for review`);
  }

  /**
   * Submits one deed in a workflow without an approval for the deed section: it is locked and reads "Submitted", nobody decides
   * on it. With that approval in the workflow only the approval of the section (sections/:code/rows/:id/submit-approval) is used.
   */
  async submitDeed(id: string, deedId: string, body: {revision: number}, actor: Actor) {
    const a = await this.applications.detailOr404(id, actor);
    const deed = (a.legal?.deeds || []).find((d: any) => d.id === deedId);
    ensure(deed, 'Save the deed before submitting it.', 404);
    ensure(
      !((a.approvalPlaces || []) as any[]).some(p => p.scope === 'SECTION' && p.sectionCode === DEED_SECTION),
      'This deed is approved through the deed section approval of the workflow.',
      409,
    );
    ensure(canEditLegal(actor, a), 'Deeds cannot be submitted at this stage.', 403);
    const legalRules = await this.legal.mandatoryLegalKeys(id);
    assertDeedSubmittable(deed, actor, body.revision, legalRules.deedKeys);
    // how many stakeholders a deed needs and what their shares add up to are business rules of the stakeholder fields (Master Data)
    const attached = await loadAttachedRules(this.db.pool);
    const broken = listRuleGaps({legal: {deeds: [deed]}}, attached.filter(r => r.sectionCode !== DEED_SECTION), t => t === 'LEGAL');
    if (broken.length) throw new Problem(422, `${broken[0].label} (${broken[0].detail}). Correct the stakeholders and save, then try again.`);
    const gaps = deedMandatoryGaps(deed, {
      deedMandatoryKeys: legalRules.deedKeys,
      stakeholderMandatoryKeys: legalRules.stakeholderKeys,
      deedLabels: legalRules.deedLabels,
      stakeholderLabels: legalRules.stakeholderLabels,
    });
    if (gaps.deedMissing.length || gaps.stakeholderMissing.length) {
      throw new Problem(422, formatDeedMandatoryError(deed, gaps));
    }
    const noIdentityFile = deedIdentityFileError(deed);
    if (noIdentityFile) throw new Problem(422, noIdentityFile);
    await this.db.transaction(conn =>
      this.legal.setApproval(conn, id, deedId, 'APPROVED', {decidedAt: new Date(), by: by(actor)}),
    );
    await recordActivity(
      {
        applicationId: id,
        stageCode: a.workflowStage?.code,
        section: 'Legal',
        tabIndex: 5,
        actionType: 'DEED_SUBMIT',
        title: `Deed ${deed.deedNumber} submitted`,
        details: 'No approval step for the deeds in this workflow.',
        previousStatus: a.status,
        newStatus: a.status,
        // Read back as the deed's approval history.
        changes: {deedId, deedNumber: deed.deedNumber, action: 'SUBMIT', status: 'APPROVED', comments: ''},
      },
      actor,
    );
    return this.applications.detailOr404(id, actor);
  }
}
