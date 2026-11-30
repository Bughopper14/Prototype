import crypto from 'node:crypto';
import {Injectable} from '@nestjs/common';
import {
  canEditLegal,
  DEED_SECTION,
  deedTransition,
  mergeLegal,
  saveSingleDeed,
} from '@liugong/shared';
import {CrmDatabase} from '../../core/db/crm-database';
import {ensure} from '../../core/domain';
import {recordActivity} from '../activity/activity-log';
import {notifyUsers} from '../activity/notifications';
import type {Actor} from '../auth/session';
import {ApplicationsService} from '../applications/applications.service';
import {LegalRepository} from './legal.repository';
import {userId} from '../../core/db/user-id';

const by = (actor: Actor) => userId(actor);

/** Legal tab: deeds with their stakeholders, and the deed approval (submit → approve, or reject). */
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
  private async store(id: string, previous: any, incoming: any, actor: Actor, closed: boolean) {
    ensure(incoming && typeof incoming === 'object' && !Array.isArray(incoming), 'Format data legal tidak valid.', 422);
    if (incoming.deeds !== undefined) {
      ensure(Array.isArray(incoming.deeds), 'Daftar akta harus berupa array.', 422);
      for (const d of incoming.deeds) {
        ensure(d && typeof d === 'object' && !Array.isArray(d), 'Setiap item akta harus berupa objek.', 422);
        if (!d.id) d.id = crypto.randomUUID();
      }
    }
    // a new deed is added until the FAP stage is approved
    const known = new Set(((previous.deeds || []) as any[]).map(d => d.id));
    ensure(!closed || !(incoming.deeds || []).some((d: any) => !known.has(d.id)), 'Stage FAP sudah approved, akta baru tidak dapat ditambahkan.', 409);
    // a submitted or approved deed stays as it is (it is not written again)
    const frozen: any[] = ((previous.deeds || []) as any[]).filter(d => d.frozen);
    const text = (key: string, v: any) => {
      const s = String(v ?? '').trim();
      return /date$/i.test(key) ? s.slice(0, 10) : key === 'type' ? s.toLowerCase() : s;
    };
    for (const old of frozen) {
      const next = incoming.deeds?.find((d: any) => d.id === old.id);
      ensure(incoming.deeds === undefined || next, 'Akta yang sudah diajukan atau disetujui tidak dapat dihapus.', 409);
      const changed = next && ['type', 'deedNumber', 'deedDate', 'notaryName', 'ministerialDecreeNumber', 'ministerialDecreeDate'].some(k => text(k, next[k]) !== text(k, old[k]));
      ensure(!changed, 'Akta yang sudah diajukan atau disetujui tidak dapat diubah.', 409);
    }
    const merged = mergeLegal(previous, incoming);
    await this.db.transaction(conn => this.legal.save(conn, id, merged, by(actor), new Set(frozen.map(d => d.id))));
    if ((incoming.deeds || []).some((d: any) => !known.has(d.id))) await this.applications.restartStageApproval(id, actor);
  }

  /** Whole legal tab (deeds and the stakeholders of the selected deed). */
  async saveDraft(id: string, body: any, actor: Actor) {
    const existing = await this.applications.detailOr404(id, actor);
    ensure(canEditLegal(actor, {}), 'Akun ini tidak dapat mengubah akta.', 403);
    const legal = structuredClone(body.legal || (body.deeds ? body : Array.isArray(body) ? {deeds: body} : {deeds: []}));
    if (body.stakeholders && Array.isArray(legal.deeds)) {
      const selected = legal.selectedDeedId || legal.deeds[0]?.id;
      const target = legal.deeds.find((d: any) => d.id === selected) || legal.deeds[0];
      if (target) target.stakeholders = body.stakeholders;
    }
    await this.store(id, existing.legal || {deeds: []}, legal, actor, !!existing.fapStageApproved);
    await this.applications.touchScreenStage(null, id, 'FAP', actor);
    return this.applications.detailOr404(id, actor);
  }

  /** One deed from the approval dialog. */
  async saveDeed(id: string, deedId: string, deed: any, actor: Actor) {
    const a = await this.applications.detailOr404(id, actor);
    const legal = a.legal || {deeds: []};
    ensure(canEditLegal(actor, {}), 'Akun ini tidak dapat mengubah akta.', 403);
    await this.store(id, legal, saveSingleDeed(legal, deedId, deed), actor, !!a.fapStageApproved);
    await this.applications.touchScreenStage(null, id, 'FAP', actor);
    await recordActivity(
      {
        applicationId: id,
        stageCode: a.workflowStage?.code,
        section: 'Legal',
        tabIndex: 5,
        actionType: 'UPDATE',
        title: `Akta ${deed?.deedNumber || ''} saved for review`,
        previousStatus: a.status,
        newStatus: a.status,
      },
      actor,
    );
    return this.applications.detailOr404(id, actor);
  }

  /** SUBMIT / APPROVE / REJECT / REMARKS on one deed. Stored on the deed row (approval_status ...). */
  async deedApproval(id: string, deedId: string, body: {action: string; revision: number; comments: string}, actor: Actor) {
    const a = await this.applications.detailOr404(id, actor);
    const deed = (a.legal?.deeds || []).find((d: any) => d.id === deedId);
    ensure(deed, 'Simpan akta terlebih dahulu sebelum mengajukan.', 404);
    // One deed, one approval: when the workflow configures a deed-section approval, only that approval decides.
    ensure(
      !((a.approvalPlaces || []) as any[]).some(p => p.scope === 'SECTION' && p.sectionCode === DEED_SECTION),
      'Akta ini disetujui lewat approval section akta pada workflow, bukan lewat review ini.',
      409,
    );
    if (body.action === 'SUBMIT') ensure(canEditLegal(actor, a), 'Pengajuan akta tidak tersedia pada tahap ini.', 403);
    const updated = deedTransition(deed, body.action, actor, {revision: body.revision, comments: body.comments});
    await this.db.transaction(conn => this.legal.saveApproval(conn, id, updated, by(actor)));
    const status = updated.approval?.status;
    await recordActivity(
      {
        applicationId: id,
        stageCode: a.workflowStage?.code,
        section: 'Legal',
        tabIndex: 5,
        actionType: `DEED_${body.action}`,
        title: `Akta ${deed.deedNumber} — ${body.action}`,
        details: body.comments || '',
        previousStatus: a.status,
        newStatus: a.status,
        // Read back as the deed's approval history.
        changes: {deedId, deedNumber: deed.deedNumber, action: body.action, status, comments: body.comments || ''},
      },
      actor,
    );
    const where = [a.companyName, `Akta ${deed.deedNumber}`].filter(Boolean).join(' · ');
    // The deed was decided: the user who submitted it acts next.
    if (body.action !== 'SUBMIT' && deed.approval?.submittedById)
      await notifyUsers([Number(deed.approval.submittedById)], actor, {
        applicationId: id,
        deedId,
        type: 'DEED_APPROVAL',
        title: status === 'APPROVED' ? 'Akta disetujui' : 'Akta dikembalikan untuk revisi',
        message: `${where} ${status === 'APPROVED' ? 'disetujui' : 'dikembalikan'} oleh ${actor.name}.${body.comments ? ' ' + body.comments : ''}`,
      });
    return this.applications.detailOr404(id, actor);
  }
}
