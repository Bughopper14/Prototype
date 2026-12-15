# LiuGong Finance - Portal and CRM (LOS)

The CRM of **PT LiuGong Finance Indonesia (LFI)** takes a financing application for heavy equipment from the first customer
data to the final approval. One application collects the customer profile, legal deeds, stakeholders, financial statements,
documents, financing terms and units, and a Pre-Analysis. Every stage, document and form goes through configurable approval
steps, and every important step is kept as a frozen version.

Nothing in the flow is hard-coded: stages, groups, required documents, mandatory fields, approval levels and roles are data in
the database and are edited in the app (Workflow, Customize master data, User Management).

## Getting in

1. Open the app and sign in with your username and password.
2. The **Apps Hub** (gallery) shows the applications your account may open: **CRM Dashboard** and **User Management**.
3. After repeated failed sign-ins from one IP address, sign-in is locked for a while (10 failures, 15 minutes).

A session ends after a period without activity. The default comes from `SESSION_INACTIVITY_MINUTES` (15 minutes when it is not
set; `.env.example` sets 15). Each user can get their own timeout in User Management; `0` means no idle logout. Administrators
(users flagged as admin, or holding the Super Admin role) have no idle logout unless a timeout is set for them. Every session also
has a hard limit:

| Setting | Applies to | Default when the key is not set | Minimum |
| --- | --- | --- | --- |
| `SESSION_INACTIVITY_MINUTES` | idle logout of users without their own timeout | 15 | - |
| `SESSION_MAX_LIFETIME_MINUTES` | total length of a session of a user with an idle logout | 480 (8 hours); `.env.example` sets 120 for a stricter office policy | 60 |
| `SESSION_ABSOLUTE_MINUTES` | total length of a session without idle logout (administrators, "unlimited" users) | 720 | 60 |

## CRM menu

The menu shows only the pages the account has authority for.

| Page | Address | What it is for |
| --- | --- | --- |
| Overview | `/crm-dashboard` | Dashboard with metrics and the application list |
| Applications | `/crm-dashboard/applications` (`/new`, `/:id`) | List of applications, **+ New application**, application workspace |
| Document desk | `/crm-dashboard/document-desk` | Queue of checklist documents to verify, by status |
| Customers | `/crm-dashboard/customers` (`/:customerKey`) | Customer directory and customer profile; start a new application for a customer; export |
| Customize master data | `/crm-dashboard/master-data` (`/:category`, `/:category/:level`) | Master lists (branches, industries, banks, equipment, regions, legal lists and more) and **Master Approval** |
| Workflow | `/crm-dashboard/workflows` (`/:workflowId`) | Workflow editor and history |
| Notifications | `/crm-dashboard/notifications` | Notifications for the signed-in user (an admin authority shows all users) |
| Activity | `/crm-dashboard/activity` | Audit trail of what users did |
| Inbox | `/crm-dashboard/inbox` | Items waiting for the signed-in user (header button with a counter) |

Other addresses: `/login`, `/gallery` (Apps Hub) and `/user-management`.

The header also has an **Inbox** button with a counter (see below).

## Creating an application

**+ New application** opens a dialog. Choose a **new customer** or an **existing customer** (search the directory; if the
company name is already registered the dialog offers the existing customer). The **PIC Marketing** defaults to the signed-in
user and can be changed. A new application is created as a draft in the active workflow. It has no FAP number yet: the
**Generate FAP number** button creates it when it is needed. Before the first save only the FAP form, Financial statements and
Pre Analysis form tabs can be opened.

## The application workspace

The top stepper shows the stages of the workflow the application runs on. The tabs depend on the stage.

| Tab | Content |
| --- | --- |
| FAP Form | The FAP form sections: Debtor Identity and Classification, Registration Office and Company Domicile, Primary Contact (PIC), Business Profile and Deed Legality, Industry Segmentation and Active Projects, Financing Purpose and Fixed Assets, References, Financing Proposal, Financial Statements. A live preview of the FAP sheet sits beside the form. |
| Legal | Deeds (establishment and amendments) with number, date, ministerial decree and remarks category |
| Stakeholders | Directors, commissioners and shareholders |
| Document Comparison | The signed FAP compared with the data on the form |
| Document Checklist | The documents the workflow requires, with upload and verification status |
| Pre Analysis Form | The Pre-Analysis form (Pre-Analysis stage), with the **Pre-analysis Documents** comparison of the signed document (see below) |
| Submit | What is still missing, and the button that submits the stage |
| Approvals | Approval steps and rounds of the stage, group, sections and documents |
| Activity | The audit trail of this application |

A tab is offered only when the user has the matching view authority; saving a section needs the matching edit authority
(for example `CRM_LEGAL_EDIT`, `CRM_STAKEHOLDER_EDIT`, `CRM_FINANCING-UNIT_EDIT`).

### Legal and stakeholders

A deed has its own approval state: Not submitted, In approval, Approved or Rejected. An approved deed is locked; a rejected
deed (or one reopened by the rejection of its stage or group) is changed and submitted again. Who approves a deed is decided by
the approval assigned to the Legal section in the workflow. Stakeholders are people or companies with their identity documents
and share ownership.

### OCR

OCR is a suggestion. Names and dates must be checked by a person. It runs in a Python service that the backend starts and
keeps loaded.

| Where | Document | What it fills |
| --- | --- | --- |
| FAP Form, Debtor Identity section: NIB scan | NIB | NIB number, company name, address, administrative regions, contacts and issue date |
| FAP Form: NPWP scan | Company NPWP | The NPWP data of the company (NPWP pop-up) |
| Legal tab, stakeholder editor | KTP, NPWP, Passport, KITAS | The identity fields of the person (KTP + NPWP for Indonesian people, Passport + KITAS for foreigners) |
| Document Comparison | Signed FAP | The differences between the signed document and the form data |

The regions of a NIB are matched against the master data (village, district, city, province, postal code). If the OCR service
cannot be reached, the NIB modal can fall back to reading the picture in the browser; if nothing can be read, the fields stay
empty and are filled by hand. A signed FAP is checked to be a real FAP form before it is stored.

### Pre-Analysis: the signed document comparison

The Pre-Analysis form is printed, signed and uploaded again. The comparison checks that the signed paper still says what the
system says.

1. **Upload.** On the Pre-analysis Documents tab choose the signed file (PDF or image, up to 20 MB and 30 pages). The checklist
   does not take this document: it can only be uploaded here. A file that is not a Pre-Analysis document is refused.
2. **Scan.** The system freezes the form as it is now and the OCR service reads the file. While it reads, the tab shows
   "scanning" and the **Submit** button stays disabled; a big file can take a minute or more. **Re-scan OCR** reads the same file
   again, **Check again** reloads the result.
3. **Differences table.** Every printed piece of the seven sections is listed with what the system says, what the signed paper
   says and a status: **Match**, **Different**, **Not read** (the OCR was not sure; never counted as a difference), **Missing**
   or **Extra**. Short fields (up to 40 letters), dates, numbers and ticks must be exactly equal; free text matches from 90 percent
   equal letters when its numbers are equal. There is a table view, a focus view (one section with the page next to it) and a
   side-by-side view of the system form and the signed file.
4. **Notes.** The verification remarks are written under the table and saved with **Save remarks**; they are kept with the file.
5. **Archive.** A version is frozen when the Pre-Analysis stage is submitted, rejected at any level, or approved by the last
   level (an approval in between makes none), and when the group the stage belongs to (Marketing) is approved or rejected. The **Pre-analysis Stage Archive** lists them, newest first: the form exactly as it
   was, the signed file, the differences, the remarks and, for a decided stage, who decided it at which level, why, and what every
   level of that round did. The rounds of the document comparison approval itself make no version; they stay in the Approvals
   tab history. An archived version can be read but never changed: a later Re-scan or remarks edit of
   the same file does not change it.
6. **Submit.** **Submit Pre-analysis Document** locks the file and its comparison and hands it to the approvers (the
   comparison section of the Pre-Analysis stage, or the document approval when the workflow has no section for it). Unsaved
   remarks are saved first.
7. **Approval.** Approvers decide on the Approvals tab or in the Inbox. A rejection shows who rejected it and why, and unlocks the
   file: upload a corrected file (or fix the form) and submit again. After a submit, a new upload restarts the approval.

## Workflow: stages, groups and approvals

A **workflow** is a configuration made of:

- **Groups** and **stages** inside them. Groups with the same order run in parallel, and so do stages with the same order inside
  a group.
- For each stage: the **form** it uses (FAP form, Pre-analysis form, ICLF form), the **documents** it needs (default and
  mandatory flags) and the **mandatory fields**.
- **Approval assignments** that attach a Master Approval to a group, a stage, a section (for example the Legal deeds) or a single
  document.

Only one workflow is active at a time and new applications use it. A workflow is edited as a draft, validated, activated,
duplicated or deleted (never while active), and every saved version is kept in its history. The seed contains the workflows
"Alur Pembiayaan Alat Berat" and two variants; the active one is **akta wajib** (mandatory documents plus at least one deed with
number and date). Its default structure is:

```mermaid
flowchart LR
    subgraph MKT [Group: Marketing, runs in parallel]
        FAP[FAP Stage<br/>FAP form]
        PA[Pre-analysis<br/>Pre-analysis form]
    end
    subgraph COM [Group: Committee]
        ICLF[ICLF<br/>ICLF form]
    end
    MKT --> COM
    COM --> DONE([Approved])
```

Documents of the active workflow: FAP, NIB, NPWP, KTP or passport and the Pre-analysis sheet are mandatory; the stakeholders'
NPWP or E-KITAS, the Deed and the ICLF credit committee sheet are listed but optional.

### Master Approval

A Master Approval (in Customize master data) is an ordered list of **levels**. Each level asks for an **authority** (anyone who
holds it can decide) or for the **PIC Marketing** of the application. Several authorities on one level are asked together; the next
level starts after the previous one is approved. Examples in the seed: FAP approval by Business Support, then Credit Analyst and
Legal; Pre-analysis by PIC Marketing, Credit Analyst, then Business Support and Legal; ICLF by Legal, then Management. Approvals
have their own history and versions and can be cloned, activated and deactivated.

### Submit, approve, reject

1. The Submit tab lists what is missing (mandatory fields, documents) and submits the stage. Everything under the stage is then locked: the form, the signed documents, Legal (no new deed, no new deed file), the documents that come in with the form and the documents that have no form (no new file, no new document type in the checklist). A change after that is a change request (planned); until it exists the only way back is a rejection.
2. The steps of the assigned approval get status Waiting or Pending and the holders of the authority are notified.
3. An approver approves or rejects a step in the Approvals tab or from the Inbox. A rejection reopens what the submit had locked
   and the application is submitted again in a new round. Earlier rounds stay as history.
4. When every step of a scope is approved the scope is Approved; states are In progress, In approval, Rejected and Approved.

## Inbox, Document desk and notifications

- **Inbox** collects what waits for the signed-in user across all applications, in three tabs: **Document checklist** (files to upload or
  fix), **Submit** (stages ready to submit) and **Approvals** (steps waiting for the user's approval). Notifications link
  straight to the right item.
- **Document desk** lists checklist documents by status: Needs action, Needs changes, Waiting verification, Missing file,
  Verified, All documents, with search, sorting and export.
- **Notifications** have a bell in the header and a page. They are created for workflow steps, documents, deeds, document
  comparison and PIC assignment, and are marked as read by the user.

## Freeze and versions

An immutable copy (a new version, the earlier one stays) is made when a signed FAP or Pre-Analysis file is uploaded, when a stage
is submitted, and when its approval is decided (rejected at any level, or approved by the last level). A group decision (Marketing,
approved or rejected) makes a version of every stage of the group. The copy made at an upload
is the data the file is compared with; it is not listed in the FAP Stage Archive or the Pre-analysis Stage Archive, which show the
stage versions only. A freeze holds the FAP form data, the Pre-Analysis form, the approval steps of every round,
the document checklist with its files, and the workflow version the application ran on. Master values are stored as literal
codes and names, so later master data changes do not alter a snapshot. Workflows and Master Approvals keep their own version
history, with the applications that ran on each version. The API refuses any change to a frozen FAP archive.

## Activity

The Activity page and the Activity tab show who did what, when, in which section and tab, with the status before and after and
the changed values. Entries are written by the application as things happen; the application has no code that edits or deletes
them. The database itself has no triggers that block changes to the table.

## User Management

For accounts with `manage_system` (open from the Apps Hub): **Users**, **Roles**, **Authorities**, **Departments**,
**Applications**, **Sessions** and **Audit**. Roles are data (`users_roles` with a set of authorities per role), not code. Admins
create users, assign roles per application, set the session timeout, end sessions (force logout) and change authorities. The seed
has CRM roles such as Marketing (MKT), Business Support (BS), Credit Analyst (CA), Legal Officer (LEGAL), Credit Committee, Quality
Assurance (QA), Finance, Legal Approval and Super Admin; what each role may do is decided by its authorities in the database, so
check User Management rather than this list.

## Running the application

Needs Node.js 22+, pnpm 9, MySQL 8 and Python 3.12 (for OCR).

```sh
pnpm install
cp apps/backend/.env.example apps/backend/.env   # fill DB_HOST, DB_USER, DB_PASSWORD, DB_NAME (MySQL); JWT_SECRET unless NODE_ENV=development
mysql -u root -p < apps/backend/db/1-schema.sql   # creates the crm_liugong database and every table
mysql -u root -p < apps/backend/db/2-seed.sql     # reference / master data and the default workflow
pnpm user:create admin "<password>" "System Admin" --admin   # new database only
pnpm dev                                          # app: http://localhost:3000, API: http://localhost:3001
```

Open the app at **<http://localhost:3000>**. Port 3001 is the API only, not a screen.

Document OCR (KTP, NPWP, NIB, FAP, passport, KITAS, signed Pre-Analysis) uses the Python service in `apps/backend/src/modules/crm/ocr/python`. How to install it is in the OCR
section of [TECHNICAL.md](TECHNICAL.md).

Technical documentation (monorepo layout, database, API, security, scripts, performance) is in **[TECHNICAL.md](TECHNICAL.md)**.

---
Copyright © 2026 **PT LiuGong Finance Indonesia**. All rights reserved.
