// one-off tool (not a test): saves the screen-shaped Pre-analysis form of an application as a fixture (read only, opens the live database).
// Run from apps/backend:  npx tsx --import ./src/config/load-env.ts scripts/dev/pa-save-form-fixture.mts <application number prefix> <out.json>
import mysql from 'mysql2/promise';
import fs from 'node:fs';
import {readRows, readMasters, readDerived} from '../../src/modules/crm/preanalysis/store/form-reader';
import {fromRows} from '../../src/modules/crm/preanalysis/store/form-mapping';
const pool = mysql.createPool({host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME || 'crm_liugong'});
const q = {query: (sql: string, args?: unknown[]) => pool.query(sql, args as any)};
const [[app]]: any = await pool.query("select id from crm_applications where application_number like ?", [process.argv[2] + '%']);
const stored = await readRows(q, app.id);
const masters = await readMasters(q);
const derived = await readDerived(q, app.id);
const form = fromRows(stored!.rows, masters, derived);
const [[st]]: any = await pool.query('select name from crm_master_preanalysis_project_statuses where code=?', [form.projectStatus]);
const [[rc]]: any = await pool.query('select name from crm_master_preanalysis_recommendations where code=?', [form.recommendation]);
const [opts]: any = await pool.query('select code,name from crm_master_preanalysis_investment_options');
fs.writeFileSync(process.argv[3], JSON.stringify({form, names: {projectStatus: st?.name || '', recommendation: rc?.name || '', investmentOptions: Object.fromEntries(opts.map((o: any) => [o.code, o.name]))}}, null, 1));
console.log('saved', Object.keys(form).length, 'keys');
await pool.end();
