import type {PoolConnection} from 'mysql2/promise';
import crypto from 'node:crypto';
import {
  type MasterCatalog,
  type MasterItem,
} from '@liugong/shared';
import {Injectable} from '@nestjs/common';
import {CrmDatabase} from '../../../../core/db/crm-database';
import {CRM} from '../../../../core/db/crm-tables';
import {toCode} from '../../../../core/domain/code';
import {type UserId} from '../../../../core/db/user-id';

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
      `SELECT d.code,d.name,d.title,d.default_section,d.description FROM ${CRM.masterDocumentTypes} d
       ORDER BY d.sort_order,d.created_at,d.id`,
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
          }) satisfies MasterItem,
      ),
    };
  }

  /** The Master Data screen edits document type metadata. A new type defaults its title to its name if omitted. */
  async save(catalog: MasterCatalog, by: UserId, conn?: PoolConnection) {
    await this.db.within(conn, async c => {
      for (const item of catalog.documents || []) {
        const title = (item.title || item.name).trim();
        const section = item.section?.trim() || null;
        const description = item.description?.trim() || null;
        const [rows] = await c.execute<any[]>(
          `SELECT name,title,default_section,description FROM ${CRM.masterDocumentTypes} WHERE code=? FOR UPDATE`,
          [item.value],
        );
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
              [item.name, title, section, description, by, item.value],
            );
          }
        } else {
          await c.execute(
            `INSERT INTO ${CRM.masterDocumentTypes} (id,code,name,title,default_section,description,sort_order,created_by)
             SELECT ?,?,?,?,?,?,COALESCE(MAX(sort_order),0)+1,? FROM ${CRM.masterDocumentTypes}`,
            [crypto.randomUUID(), toCode(item.value), item.name, title, section, description, by],
          );
        }
      }
    });
    // A new document type only joins the catalog: a workflow stage lists it (Workflow setup) before any checklist shows it.
  }
}
