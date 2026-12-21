import {Injectable} from '@nestjs/common';
import {approverLabel, COMPARISON_SECTION, comparisonProfileOfDocument} from '@liugong/shared';
import {CrmDatabase} from '../../../core/db/crm-database';
import {CRM} from '../../../core/db/crm-tables';
import {userNames} from '../../../core/db/user-names';
import {type Actor} from '../../../core/http/session-port';
import {actorHasApplicationAdminView, visibleApplicationIdsForActor} from '../applications/application-visibility';
import {DEPARTMENT_MARKETING, departmentOfAuthority} from './document-desk.constants';
import {DocumentsRepository, MANDATORY} from './documents.repository';

/** The Document Desk: checklist rows across active applications, scoped to what the user has to approve. */
@Injectable()
export class DocumentDeskRepository {
  constructor(
    private readonly db: CrmDatabase,
    private readonly documents: DocumentsRepository,
  ) {}

  /**
   * Checklist rows across active applications for the Document Desk.
   * Scoped to the applications the user may see and the documents directed to that user for approval, by their authorities
   * (or PIC Marketing assignment) and the approval rules configured on each document and its parent section/stage/group.
   */
  async desk(actor?: Actor) {
    const [activeApps] = await this.db.pool.query<any[]>(
      `SELECT id,workflow_freeze_id,created_by,mkt_pic_id FROM ${CRM.applications} WHERE deleted_at IS NULL`,
    );
    const visibleIds = await visibleApplicationIdsForActor(this.db.pool, actor, activeApps);
    if (!visibleIds.size) return [];
    const appIds = [...visibleIds];
    const freezeIds = [
      ...new Set(activeApps.filter(a => visibleIds.has(a.id)).map(a => a.workflow_freeze_id).filter((id): id is string => Boolean(id))),
    ];

    const [rows] = await this.db.pool.query<any[]>(
      `SELECT c.id AS checklist_id,c.application_id,a.application_number,a.workflow_freeze_id,a.mkt_pic_id,a.created_by,
              COALESCE(t.code,c.document_code,CONCAT('CUSTOM_',LEFT(c.id,8))) AS document_code,
              COALESCE(t.name,o.custom_name,c.document_code) AS document_name,c.stage_code,COALESCE(s.name,c.stage_code) AS stage_name,
              s.form_code AS stage_form_code,
              c.assigned_role,${MANDATORY} AS is_mandatory,c.status,c.approval_status AS approvalStatus,
              c.decided_by,c.decided_at,c.created_at,c.updated_at,p.company_name,
              (SELECT COUNT(*) FROM ${CRM.applicationDocumentFiles} f WHERE f.checklist_id=c.id AND f.deleted_at IS NULL AND f.is_active=1) AS file_count,
              (SELECT MAX(COALESCE(f.uploaded_at,f.created_at)) FROM ${CRM.applicationDocumentFiles} f WHERE f.checklist_id=c.id AND f.deleted_at IS NULL AND f.is_active=1) AS latest_uploaded_at
       FROM ${CRM.applicationDocumentChecklists} c
       LEFT JOIN ${CRM.masterDocumentTypes} t ON t.id=c.document_type_id
       LEFT JOIN ${CRM.applicationDocumentOverrides} o ON o.id=c.override_id
       LEFT JOIN ${CRM.frozenWorkflowStageDocuments} sd ON sd.workflow_freeze_id=c.workflow_freeze_id AND sd.stage_code=c.stage_code AND sd.document_code=c.document_code
       LEFT JOIN ${CRM.frozenWorkflowStages} s ON s.workflow_freeze_id=c.workflow_freeze_id AND s.code=c.stage_code
       JOIN ${CRM.applications} a ON a.id=c.application_id AND a.deleted_at IS NULL
       LEFT JOIN ${CRM.fapApplicationProfiles} p ON p.application_id=a.id
       WHERE a.id IN (?)
       ORDER BY COALESCE(c.updated_at,c.created_at) ASC,COALESCE(t.sort_order,100000)`,
      [appIds],
    );
    const [holds, docMappings, [stepRows], [frozenStages], [templateRows]] = await Promise.all([
      this.documents.comparisonHolds(appIds),
      this.documents.mappings(),
      this.db.pool.query<any[]>(
        `SELECT s.application_id,s.scope_type,s.group_code,s.section_code,s.stage_code,s.document_checklist_id,
                s.subject_id,s.round_no,s.sort_order,s.authority_name,s.is_pic_marketing,s.approver_user_id,s.status,
                s.decision,s.decided_by_user_id,s.started_at,s.decided_at,s.updated_at
         FROM ${CRM.applicationApprovalSteps} s
         JOIN ${CRM.applications} a ON a.id=s.application_id AND a.deleted_at IS NULL
         WHERE s.status<>'CANCELLED' AND s.application_id IN (?)
         ORDER BY s.round_no DESC,s.sort_order ASC`,
        [appIds],
      ),
      freezeIds.length
        ? this.db.pool.query<any[]>(
            `SELECT workflow_freeze_id,code,form_code,group_code FROM ${CRM.frozenWorkflowStages} WHERE workflow_freeze_id IN (?)`,
            [freezeIds],
          )
        : Promise.resolve([[] as any[]]),
      freezeIds.length
        ? this.db.pool.query<any[]>(
            `SELECT a.workflow_freeze_id,a.scope_type,a.group_code,a.stage_code,a.section_code,a.document_code,
                    l.authority_name,l.is_pic_marketing
             FROM ${CRM.frozenWorkflowApprovalAssignments} a
             JOIN ${CRM.frozenApprovalLevels} l ON l.approval_freeze_id=a.approval_freeze_id
             WHERE a.workflow_freeze_id IN (?)`,
            [freezeIds],
          )
        : Promise.resolve([[] as any[]]),
    ]);

    const stagesByFreeze = new Map<string, {code: string; formCode: string | null; groupCode: string | null}[]>();
    for (const st of frozenStages) {
      stagesByFreeze.set(st.workflow_freeze_id, [
        ...(stagesByFreeze.get(st.workflow_freeze_id) || []),
        {code: st.code, formCode: st.form_code ?? null, groupCode: st.group_code ?? null},
      ]);
    }

    type ApprovalTarget = {authorityName: string | null; isPicMarketing: boolean; approverUserId?: number | null};
    const docTpl = new Map<string, ApprovalTarget[]>();
    const sectionTpl = new Map<string, ApprovalTarget[]>();
    const stageTpl = new Map<string, ApprovalTarget[]>();
    const groupTpl = new Map<string, ApprovalTarget[]>();
    const pushTpl = (map: Map<string, ApprovalTarget[]>, key: string, target: ApprovalTarget) => {
      map.set(key, [...(map.get(key) || []), target]);
    };

    for (const t of templateRows) {
      const target: ApprovalTarget = {authorityName: t.authority_name ?? null, isPicMarketing: !!t.is_pic_marketing};
      if (t.scope_type === 'DOCUMENT' && t.stage_code && t.document_code) {
        pushTpl(docTpl, `${t.workflow_freeze_id}:${t.stage_code}:${String(t.document_code).toUpperCase()}`, target);
      } else if (t.scope_type === 'SECTION' && t.section_code) {
        pushTpl(sectionTpl, `${t.workflow_freeze_id}:${t.section_code}`, target);
      } else if (t.scope_type === 'STAGE' && t.stage_code) {
        pushTpl(stageTpl, `${t.workflow_freeze_id}:${t.stage_code}`, target);
      } else if (t.scope_type === 'GROUP' && t.group_code) {
        pushTpl(groupTpl, `${t.workflow_freeze_id}:${t.group_code}`, target);
      }
    }

    const actorAuths = new Set(actor?.authorities || []);
    const isDeskAdmin = actorHasApplicationAdminView(actor);
    const actorUserId = actor && Number.isInteger(actor.portalUserId) ? Number(actor.portalUserId) : null;

    const matchesTarget = (t: ApprovalTarget, mktPicId: unknown) => {
      if (t.isPicMarketing) {
        const pic = t.approverUserId ?? (mktPicId !== null && mktPicId !== undefined ? Number(mktPicId) : null);
        return actorUserId !== null && pic === actorUserId;
      }
      return !!t.authorityName && actorAuths.has(t.authorityName);
    };

    const groupLatest = (steps: any[], keyFn: (s: any) => string | null) => {
      const best = new Map<string, number>();
      for (const s of steps) {
        const k = keyFn(s);
        if (!k) continue;
        best.set(k, Math.max(best.get(k) || 0, Number(s.round_no || 1)));
      }
      const out = new Map<string, any[]>();
      for (const s of steps) {
        const k = keyFn(s);
        if (!k || Number(s.round_no || 1) !== best.get(k)) continue;
        out.set(k, [...(out.get(k) || []), s]);
      }
      return out;
    };

    const docStepsByChecklist = groupLatest(
      stepRows.filter(s => s.scope_type === 'DOCUMENT' && s.document_checklist_id),
      s => s.document_checklist_id,
    );
    const sectionStepsBySubject = groupLatest(
      stepRows.filter(s => s.scope_type === 'SECTION' && s.section_code),
      s => `${s.application_id}:${s.section_code}:${s.subject_id || ''}`,
    );
    const sectionStepsByKey = new Map<string, any[]>();
    for (const [subjKey, list] of sectionStepsBySubject.entries()) {
      const lastSep = subjKey.lastIndexOf(':');
      const key = lastSep >= 0 ? subjKey.slice(0, lastSep) : subjKey;
      sectionStepsByKey.set(key, [...(sectionStepsByKey.get(key) || []), ...list]);
    }
    const stageStepsByKey = groupLatest(
      stepRows.filter(s => s.scope_type === 'STAGE' && s.stage_code),
      s => `${s.application_id}:${s.stage_code}`,
    );
    const groupStepsByKey = groupLatest(
      stepRows.filter(s => s.scope_type === 'GROUP' && s.group_code),
      s => `${s.application_id}:${s.group_code}`,
    );

    const openLowerCountByAppStage = new Map<string, number>();
    for (const list of [...docStepsByChecklist.values(), ...sectionStepsBySubject.values()]) {
      const head = list[0];
      if (!head?.application_id || !head?.stage_code) continue;
      if (list.some(s => s.status !== 'APPROVED')) {
        const k = `${head.application_id}:${head.stage_code}`;
        openLowerCountByAppStage.set(k, (openLowerCountByAppStage.get(k) || 0) + 1);
      }
    }

    const resolveApprovalContext = (r: any) => {
      const wfId = r.workflow_freeze_id;
      const docCode = String(r.document_code || '').toUpperCase();
      if (docCode.startsWith('CUSTOM_')) {
        return {targets: [] as ApprovalTarget[], stepsForStatus: [] as any[], isStageInherited: false, inheritedStageCode: r.stage_code, isCustomDoc: true};
      }
      const mapping = docCode ? docMappings.get(docCode) : undefined;
      const wfStages = stagesByFreeze.get(wfId) || [];
      const rowStage = wfStages.find(s => s.code === r.stage_code);

      const ownTpls = docCode ? docTpl.get(`${wfId}:${r.stage_code}:${docCode}`) || [] : [];
      const ownSteps = docStepsByChecklist.get(r.checklist_id) || [];
      const hasSectionMapping = !!mapping && mapping.inheritApproval && mapping.targetType === 'SECTION';
      const secTpls = hasSectionMapping ? sectionTpl.get(`${wfId}:${mapping.targetCode}`) || [] : [];
      const secSteps = hasSectionMapping ? sectionStepsByKey.get(`${r.application_id}:${mapping.targetCode}`) || [] : [];

      const targets: ApprovalTarget[] = [];
      let inheritedStageCode = r.stage_code;
      let useGroupSteps = false;

      if (ownTpls.length || ownSteps.length) {
        targets.push(...ownTpls, ...ownSteps.map(s => ({authorityName: s.authority_name, isPicMarketing: !!s.is_pic_marketing, approverUserId: s.approver_user_id})));
        if (hasSectionMapping) {
          targets.push(...secTpls, ...secSteps.map(s => ({authorityName: s.authority_name, isPicMarketing: !!s.is_pic_marketing, approverUserId: s.approver_user_id})));
        }
      } else if (hasSectionMapping) {
        targets.push(...secTpls, ...secSteps.map(s => ({authorityName: s.authority_name, isPicMarketing: !!s.is_pic_marketing, approverUserId: s.approver_user_id})));
      } else {
        if (mapping && mapping.inheritApproval && mapping.targetType === 'FORM') {
          inheritedStageCode = wfStages.find(s => s.formCode === mapping.targetCode)?.code || r.stage_code;
        }
        const stTpls = stageTpl.get(`${wfId}:${inheritedStageCode}`) || [];
        const stSteps = stageStepsByKey.get(`${r.application_id}:${inheritedStageCode}`) || [];
        if (stTpls.length || stSteps.length) {
          targets.push(...stTpls, ...stSteps.map(s => ({authorityName: s.authority_name, isPicMarketing: !!s.is_pic_marketing, approverUserId: s.approver_user_id})));
        } else {
          const grpCode = (wfStages.find(s => s.code === inheritedStageCode) || rowStage)?.groupCode || null;
          if (grpCode) {
            useGroupSteps = true;
            const grpTpls = groupTpl.get(`${wfId}:${grpCode}`) || [];
            const grpSteps = groupStepsByKey.get(`${r.application_id}:${grpCode}`) || [];
            targets.push(...grpTpls, ...grpSteps.map(s => ({authorityName: s.authority_name, isPicMarketing: !!s.is_pic_marketing, approverUserId: s.approver_user_id})));
          }
        }
      }

      const grpCode = (wfStages.find(s => s.code === inheritedStageCode) || rowStage)?.groupCode || null;
      const isStageInherited =
        !docStepsByChecklist.get(r.checklist_id) &&
        !(hasSectionMapping && sectionStepsByKey.get(`${r.application_id}:${mapping.targetCode}`));
      const stepsForStatus =
        docStepsByChecklist.get(r.checklist_id) ||
        (hasSectionMapping ? sectionStepsByKey.get(`${r.application_id}:${mapping.targetCode}`) : undefined) ||
        stageStepsByKey.get(`${r.application_id}:${inheritedStageCode}`) ||
        (useGroupSteps && grpCode ? groupStepsByKey.get(`${r.application_id}:${grpCode}`) : undefined) ||
        [];

      return {targets, stepsForStatus, isStageInherited, inheritedStageCode, isCustomDoc: false};
    };

    const uniqueApps = Array.from(
      new Map(
        rows.map(r => [
          r.application_id,
          {
            id: r.application_id,
            workflow_freeze_id: r.workflow_freeze_id,
            created_by: r.created_by,
            mkt_pic_id: r.mkt_pic_id,
          },
        ]),
      ).values(),
    );
    const visibleAppIds = actor
      ? await visibleApplicationIdsForActor(this.db.pool, actor, uniqueApps)
      : new Set(uniqueApps.map(a => a.id));

    const visibleRows = rows.filter(r => visibleAppIds.has(r.application_id));
    const scopedRows =
      !actor || isDeskAdmin
        ? visibleRows
        : visibleRows.filter(r => {
            const {targets} = resolveApprovalContext(r);
            return targets.some(t => matchesTarget(t, r.mkt_pic_id));
          });

    const roleDisplay = (authorityName?: string | null, isPicMarketing?: boolean) => {
      if (isPicMarketing) return 'PIC Marketing';
      const raw = String(authorityName || '').trim();
      if (!raw) return 'Approver';
      if (/pic\s*marketing/i.test(raw)) return 'PIC Marketing';
      const match = raw.match(/_([A-Za-z0-9]+)_(?:APPROVE|APPROVAL|REVIEW|VERIFY)$/i) || raw.match(/_([A-Za-z0-9]+)$/i);
      const token = (match?.[1] || '').toUpperCase();
      const ROLE_NAMES: Record<string, string> = {
        CA: 'Credit Analyst',
        BP: 'Business Partner',
        BS: 'Business Support',
        MGMT: 'Management',
        MANAGEMENT: 'Management',
        LEGAL: 'Legal',
        MKT: 'Marketing',
        PIC: 'PIC Marketing',
        QA: 'Quality Assurance',
        FIN: 'Finance',
        FINANCE: 'Finance',
        BM: 'Branch Manager',
        BOD: 'Board of Directors',
        RISK: 'Risk',
      };
      if (token && ROLE_NAMES[token]) return ROLE_NAMES[token];
      return approverLabel(raw, isPicMarketing);
    };

    const summarizeRound = (steps: any[], desired: 'REJECTED' | 'WAITING' | 'APPROVED') => {
      if (!steps?.length) return null;
      if (desired === 'REJECTED') {
        const rej = steps.find(s => s.status === 'REJECTED') || steps[0];
        return {
          actor: roleDisplay(rej.authority_name, !!rej.is_pic_marketing),
          at: rej.decided_at || rej.updated_at || rej.started_at || null,
        };
      }
      if (desired === 'WAITING') {
        const pending = steps.filter(s => s.status === 'PENDING');
        const active = pending.length ? pending : steps.filter(s => s.status === 'WAITING');
        if (!active.length) return null;
        return {
          actor: [...new Set(active.map(s => roleDisplay(s.authority_name, !!s.is_pic_marketing)))].join(', '),
          at: active[0].started_at || active[0].updated_at || null,
        };
      }
      const approved = [...steps]
        .filter(s => s.status === 'APPROVED')
        .sort((a, b) => new Date(b.decided_at || b.updated_at || 0).getTime() - new Date(a.decided_at || a.updated_at || 0).getTime());
      const last = approved[0];
      return last
        ? {actor: roleDisplay(last.authority_name, !!last.is_pic_marketing), at: last.decided_at || last.updated_at || null}
        : null;
    };

    const extractDeptFromTarget = (t: ApprovalTarget): string | null =>
      t.isPicMarketing ? DEPARTMENT_MARKETING : departmentOfAuthority(String(t.authorityName || '').trim());

    const [rejectedDeeds] = await this.db.pool.query<any[]>(`SELECT DISTINCT application_id FROM ${CRM.fapLegalDeeds} WHERE approval_status='REJECTED' AND deleted_at IS NULL`);
    const deedRejectedApps = new Set<string>(rejectedDeeds.map(d => d.application_id));
    const who = await userNames(scopedRows.map(r => r.decided_by));
    return scopedRows.map(r => {
      const held = holds.get(r.checklist_id);
      // The deed document row follows its deeds: one rejected deed (crm_fap_legal_deeds.approval_status) means the row needs changes (BUG-024)
      const deedRejected = !held && String(r.document_code).toUpperCase() === 'DEED' && deedRejectedApps.has(r.application_id);
      const approvalStatus = held ?? (deedRejected ? 'REJECTED' : r.approvalStatus);
      const isVerified = !deedRejected && (approvalStatus === 'APPROVED' || (!held && r.status === 'APPROVED'));
      const isRejected = approvalStatus === 'REJECTED';
      const hasFiles = Number(r.file_count || 0) > 0;
      const {targets, stepsForStatus, isStageInherited, inheritedStageCode, isCustomDoc} = resolveApprovalContext(r);
      const approvalDepartments = [...new Set(targets.map(extractDeptFromTarget).filter((x): x is string => !!x))];
      const steps = held
        ? sectionStepsByKey.get(`${r.application_id}:${comparisonProfileOfDocument(String(r.document_code || '').toUpperCase())?.section ?? COMPARISON_SECTION}`) || []
        : stepsForStatus;
      const stageLocked =
        !held &&
        isStageInherited &&
        (openLowerCountByAppStage.get(`${r.application_id}:${inheritedStageCode}`) || 0) > 0;

      const stepMatchesActor = (s: any) =>
        matchesTarget(
          {
            authorityName: s.authority_name ?? null,
            isPicMarketing: !!s.is_pic_marketing,
            approverUserId:
              s.approver_user_id === null || s.approver_user_id === undefined ? null : Number(s.approver_user_id),
          },
          r.mkt_pic_id,
        );

      const canActSteps =
        !isRejected && !isVerified && hasFiles && !stageLocked
          ? steps.filter(
              s =>
                s.status === 'PENDING' &&
                stepMatchesActor(s) &&
                !(actorUserId !== null && s.decided_by_user_id !== null && Number(s.decided_by_user_id) === actorUserId),
            )
          : [];
      const needsMyAction = canActSteps.length > 0;
      const approvedByMeWaitingOthers =
        !isRejected &&
        !isVerified &&
        hasFiles &&
        !needsMyAction &&
        steps.some(
          s =>
            s.status === 'APPROVED' &&
            ((actorUserId !== null && s.decided_by_user_id !== null && Number(s.decided_by_user_id) === actorUserId) ||
              stepMatchesActor(s)),
        );
      const waitingPendingActors = [
        ...new Set(
          steps
            .filter(s => s.status === 'PENDING')
            .map(s => roleDisplay(s.authority_name, !!s.is_pic_marketing)),
        ),
      ];

      const desired = isRejected ? 'REJECTED' : isVerified ? 'APPROVED' : 'WAITING';
      const roundInfo = summarizeRound(steps, desired);
      const fallbackDecider = !held && r.decided_by ? who(r.decided_by) : null;
      const myActionActor = needsMyAction
        ? [...new Set(canActSteps.map(s => roleDisplay(s.authority_name, !!s.is_pic_marketing)))].join(', ')
        : null;
      const myActionAt = needsMyAction
        ? canActSteps[0].started_at || canActSteps[0].updated_at || null
        : null;
      const activityAt =
        myActionAt ||
        roundInfo?.at ||
        (isVerified || isRejected ? r.decided_at : null) ||
        (hasFiles ? r.latest_uploaded_at : null) ||
        r.updated_at ||
        r.created_at;

      return {
        ...r,
        noApprovalNeeded: isCustomDoc || (!held && targets.length === 0 && steps.length === 0),
        approvalStatus,
        approvalDepartments,
        needsMyAction,
        approvedByMeWaitingOthers,
        waitingOn: waitingPendingActors.length ? waitingPendingActors.join(', ') : null,
        statusActor: myActionActor || roundInfo?.actor || fallbackDecider || null,
        statusAt: activityAt,
      };
    });
  }
}
