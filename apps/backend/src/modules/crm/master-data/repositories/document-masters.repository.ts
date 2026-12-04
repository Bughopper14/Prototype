import type {PoolConnection} from 'mysql2/promise';
import crypto from 'node:crypto';
import {
  normalizeDocumentFileTypes,
  serializeDocumentFileTypes,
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

  async catalog(catalog: MasterCatalog): Promise<MasterCatalog> {
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT d.code,d.name,d.title,d.default_section,d.description,d.accepted_file_types FROM ${CRM.masterDocumentTypes} d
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
            acceptedFileTypes: normalizeDocumentFileTypes(row.accepted_file_types),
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
        const acceptedFileTypes = serializeDocumentFileTypes(item.acceptedFileTypes);
        const [rows] = await c.execute<any[]>(
          `SELECT name,title,default_section,description,accepted_file_types FROM ${CRM.masterDocumentTypes} WHERE code=? FOR UPDATE`,
          [item.value],
        );
        if (rows.length) {
          const old = rows[0];
          const changed =
            old.name !== item.name ||
            old.title !== title ||
            (old.default_section ?? null) !== section ||
            (old.description ?? null) !== description ||
            serializeDocumentFileTypes(old.accepted_file_types) !== acceptedFileTypes;
          if (changed) {
            await c.execute(
              `UPDATE ${CRM.masterDocumentTypes} SET name=?,title=?,default_section=?,description=?,accepted_file_types=?,updated_by=? WHERE code=?`,
              [item.name, title, section, description, acceptedFileTypes, by, item.value],
            );
          }
        } else {
          await c.execute(
            `INSERT INTO ${CRM.masterDocumentTypes} (id,code,name,title,default_section,description,accepted_file_types,sort_order,created_by)
             SELECT ?,?,?,?,?,?,?,COALESCE(MAX(sort_order),0)+1,? FROM ${CRM.masterDocumentTypes}`,
            [crypto.randomUUID(), toCode(item.value), item.name, title, section, description, acceptedFileTypes, by],
          );
        }
      }
    });
    // A new document type only joins the catalog: a workflow stage lists it (Workflow setup) before any checklist shows it.
  }
}
