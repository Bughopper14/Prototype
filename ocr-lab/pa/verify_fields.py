"""Every value of the form data must be in the printed PDF (its text layer): python verify_fields.py [S M L XL]"""
import json, re, sys, os, pymupdf
BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'md', 'preanalysis', 'test-set')
L = lambda s: re.sub(r'[^0-9a-z]', '', re.sub(r'<[^>]+>', ' ', str(s)).replace('&nbsp;', ' ').lower())
MONTHS = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec']
def date(s):
    y, m, d = s[:10].split('-'); return f'{d}-{MONTHS[int(m)-1]}-{y}'
def values(f, masters):
    """(key, text) of everything the document should print"""
    v = []
    def add(k, t):
        if t not in (None, ''): v.append((k, str(t)))
    for k in ['preAnalysisNo','customerProjectName','taxId','fapNumber','leadSource','customerArea','dealerPic','lmiPic','lfiPic','customerPic','sourceOfRepayment','projectName','projectLocation','projectAddress',
              'customerRole','otherContractors','projectOwner','projectOwnerMainBusiness','bowheerInfo','financingSchemeRequested','companyBackground','uboInformation','existingFincoBackup','equipmentJobFit',
              'utilizationDuration','priorLiugongExperience','serviceAgreementFmc','deliveryStatus','qaConclusion','dealerCheck','topDealerToCustomer','topLmiToDealer','lmiArCheck','goodProjectNote','goodCustomerNote','briefNote','qaDocumentName']:
        add(k, f.get(k))
    add('preAnalysisDate', date(f['preAnalysisDate'])); add('deliveryDate', date(f['deliveryDate']))
    add('equity', '{:,}'.format(int(f['equity'])).replace(',', '.')); add('paidUpCapital', '{:,}'.format(int(f['paidUpCapital'])).replace(',', '.'))
    status = next(x['name'] for x in masters['preanProjectStatuses'] if x['value'] == f['projectStatus']); add('projectStatus', status); add('projectStatusRemarks', f.get('projectStatusRemarks'))
    for c in f['investmentPlanSelected']: add('investmentPlan-' + c, f['investmentPlanRemarks'].get(c))
    for key in ('currentProjects', 'historyProjects', 'investmentProjectPlans'):
        for gi, g in enumerate(f[key]):
            add(f'{key}-{gi}-head', g['headName'])
            for pi, p in enumerate(g['projects']): add(f'{key}-{gi}-{pi}', ' '.join(x for x in (p['projectName'], p['location'], p['scope']) if x))
    for i, u in enumerate(f['uboInfo']): add(f'uboInfo-{i}-name', u['name']); add(f'uboInfo-{i}-dob', date(u['dateOfBirth']))
    for i, m in enumerate(f['milestones']): add(f'milestones-{i}-year', m['year']); add(f'milestones-{i}-text', m['milestone'])
    for i, u in enumerate(f['unitComposition']): add(f'unit-{i}-cat', u['kategoriAset']); add(f'unit-{i}-brand', u['brand']); add(f'unit-{i}-qty', u['qty'])
    for k, r in f['entitySlikReviews'].items():
        add(f'slik-{k}-entity', r['entityName'].upper())
        for i, l in enumerate(r['lenderExposures']): add(f'slik-{k}-l{i}', l['lender']); add(f'slik-{k}-l{i}-plafond', l['plafond']); add(f'slik-{k}-l{i}-rate', l['rate'])
        add(f'slik-{k}-notes', r['pefindoNotes']); add(f'slik-{k}-terms', r['pefindoTerms']); add(f'slik-{k}-noRecord', r['noRecordRemarks'])
    add('slikPefindoHighlight', f.get('slikPefindoHighlight'))
    rec = next(x['name'] for x in masters['preanRecommendations'] if x['value'] == f['recommendation']); add('recommendation', rec.upper())
    for i, s in enumerate(f['suggestions']): add(f'suggestion-{i}', s)
    for i, c in enumerate(f['competitionTable']): add(f'comp-{i}-finco', c['finco']); add(f'comp-{i}-rate', c['rate']); add(f'comp-{i}-purpose', c['purpose'])
    for i, s in enumerate(f['signatories']): add(f'sig-{i}-role', s['role']); add(f'sig-{i}-name', s['name']); add(f'sig-{i}-position', s['position'])
    return v
for size in (sys.argv[1:] or ['S', 'M', 'L', 'XL']):
    d = json.load(open(f'{BASE}/data_{size}.json', encoding='utf8')); pdf = pymupdf.open(f'{BASE}/doc_{size}.pdf')
    text = L(' '.join(p.get_text() for p in pdf))
    vals = values(d['form'], d['masters'])
    missing = [k for k, t in vals if L(t) and L(t) not in text]
    print(f'{size}: {len(pdf)} pages, {len(vals)} values checked, {len(missing)} not found in the PDF', missing[:20])
