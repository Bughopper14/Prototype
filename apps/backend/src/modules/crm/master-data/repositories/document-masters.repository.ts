import type {PoolConnection} from 'mysql2/promise';
import crypto from 'node:crypto';
import {
  type MasterCatalog,
  type MasterItem,
} from '@liugong/shared';
import {Injectable} from '@nestjs/common';
import {CrmDatabase} from '../../../../core/db/crm-database';
import {CRM} from '../../../../core/db/crm-tables';
import {ensure} from '../../../../core/domain';
import {toCode} from '../../../../core/domain/code';
import {type UserId} from '../../../../core/db/user-id';
import {dropUploadFileTypes} from '../../documents/upload-file-types';

/** Document types for the checklist (a catalog; which stage lists which document is set in Workflow setup). */
@Injectable()
export class DocumentMastersRepository {
  static readonly groups = ['documents'];
  constructor(private readonly db: CrmDatabase) {}

  /**
   * Master Data > Document Mapping (read only): which form or section each document type follows (crm_master_mapping_documents), with the names.
   * Without an approval of its own in a workflow a document follows that approval (inherit_approval) and is uploaded only through it (block_manual_upload).
   */
  async mappingList() {
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT m.document_code,d.name AS document_name,m.target_type,m.target_code,m.inherit_approval,m.block_manual_upload,
              COALESCE(f.name,s.name) AS target_name,sf.name AS section_form_name
       FROM ${CRM.masterMappingDocuments} m
       LEFT JOIN ${CRM.masterDocumentTypes} d ON d.code=m.document_code
       LEFT JOIN ${CRM.masterForms} f ON m.target_type='FORM' AND f.code=m.target_code
       LEFT JOIN ${CRM.masterFormSections} s ON m.target_type='SECTION' AND s.code=m.target_code
       LEFT JOIN ${CRM.masterForms} sf ON sf.code=s.form_code
       ORDER BY d.sort_order,m.document_code`,
    );
    return rows.map(r => ({
      documentCode: String(r.document_code),
      documentName: r.document_name ?? String(r.document_code),
      targetType: String(r.target_type) as 'FORM' | 'SECTION',
      targetCode: String(r.target_code),
      targetName: r.target_name ?? String(r.target_code),
      /** For a section: the form it is in. */
      formName: r.section_form_name ?? null,
      inheritApproval: !!Number(r.inherit_approval),
      blockManualUpload: !!Number(r.block_manual_upload),
    }));
  }

  async catalog(catalog: MasterCatalog): Promise<MasterCatalog> {
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT d.code,d.name,d.title,d.default_section,d.description,
              (SELECT GROUP_CONCAT(l.business_rule_code ORDER BY l.created_at SEPARATOR '\n') FROM ${CRM.masterDocumentTypeBusinessRules} l WHERE l.document_code=d.code) AS rule_codes
       FROM ${CRM.masterDocumentTypes} d
       ORDER BY CASE WHEN d.code='OTHER' THEN 1 ELSE 0 END, d.sort_order, d.created_at, d.id`,
    );
    return {
      ...catalog,
      documents: rows.map(
        row =>
          ({
            value: row.code,
            name: row.name,
            title: row.title,
            active: true,
            ...(row.default_section ? {section: row.default_section} : {}),
            ...(row.description ? {description: row.description} : {}),
            ruleCodes: row.rule_codes ? String(row.rule_codes).split('\n').filter(Boolean) : [],
          }) satisfies MasterItem,
      ),
    };
  }

  /** The Master Data screen edits document type metadata (and attached FILE rules when provided). A new type defaults its title to its name if omitted. */
  async save(catalog: MasterCatalog, by: UserId, conn?: PoolConnection) {
    let rulesTouched = false;
    await this.db.within(conn, async c => {
      for (const item of catalog.documents || []) {
        const title = (item.title || item.name).trim();
        const section = item.section?.trim() || null;
        const description = item.description?.trim() || null;
        const [rows] = await c.execute<any[]>(
          `SELECT name,title,default_section,description FROM ${CRM.masterDocumentTypes} WHERE code=? FOR UPDATE`,
          [item.value],
        );
        const docCode = rows.length ? String(item.value) : toCode(item.value);
        if (rows.length) {
          const old = rows[0];
          const changed =
            old.name !== item.name ||
            old.title !== title ||
            (old.default_section ?? null) !== section ||
            (old.description ?? null) !== description;
          if (changed) {
            await c.execute(
              `UPDATE ${CRM.masterDocumentTypes} SET name=?,title=?,default_section=?,description=?,updated_by=? WHERE code=?`,
              [item.name, title, section, description, by, docCode],
            );
          }
        } else {
          await c.execute(
            `INSERT INTO ${CRM.masterDocumentTypes} (id,code,name,title,default_section,description,sort_order,created_by)
             SELECT ?,?,?,?,?,?,COALESCE(MAX(CASE WHEN code='OTHER' THEN 0 ELSE sort_order END),0)+1,? FROM ${CRM.masterDocumentTypes}`,
            [crypto.randomUUID(), docCode, item.name, title, section, description, by],
          );
        }
        if (Array.isArray(item.ruleCodes)) {
          const ids = [...new Set(item.ruleCodes.map(x => String(x || '').trim()).filter(Boolean))];
          const [had] = await c.query<any[]>(`SELECT business_rule_code FROM ${CRM.masterDocumentTypeBusinessRules} WHERE document_code=?`, [docCode]);
          const already = new Set<string>(had.map((r: any) => String(r.business_rule_code)));
          const same = ids.length === already.size && ids.every(x => already.has(x));
          if (!same) {
            if (ids.length) {
              const [rules] = await c.query<any[]>(`SELECT code, value_type, is_active FROM ${CRM.masterBusinessRules} WHERE code IN (?)`, [ids]);
              ensure(rules.length === ids.length, 'A business rule was not found (it may have been deleted). Reload the page.', 404);
              for (const r of rules) {
                ensure(r.value_type === 'FILE', `${r.code} is a ${String(r.value_type).toLowerCase()} rule; document types take file type rules only.`, 422);
                ensure(r.is_active || already.has(r.code), `${r.code} is switched off.`, 422);
              }
            }
            await c.query(
              `DELETE FROM ${CRM.masterDocumentTypeBusinessRules} WHERE document_code=?${ids.length ? ' AND business_rule_code NOT IN (?)' : ''}`,
              ids.length ? [docCode, ids] : [docCode],
            );
            for (const ruleCode of ids.filter(x => !already.has(x))) {
              await c.query(
                `INSERT INTO ${CRM.masterDocumentTypeBusinessRules} (id, document_code, business_rule_code, created_by) VALUES (?,?,?,?)`,
                [crypto.randomUUID(), docCode, ruleCode, by],
              );
            }
            rulesTouched = true;
          }
        }
      }
    });
    if (rulesTouched) dropUploadFileTypes();
    // A new document type only joins the catalog: a workflow stage lists it (Workflow setup) before any checklist shows it.
  }
}
