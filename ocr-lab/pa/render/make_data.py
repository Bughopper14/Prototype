"""Fully filled Pre-analysis forms of three sizes (every field of the document), as the screens hold them: python make_data.py outdir
S = about 4 pages, M = about 7 pages, L = about 10 pages (long free text, many rows, many entities)."""
import base64, io, json, os, random, sys
from PIL import Image, ImageDraw, ImageFont

random.seed(11)
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)

COMPANIES = ['PT Bumi Selaras Energi', 'PT Nusantara Karya Energi', 'PT Anugerah Mineral Abadi', 'PT Mitra Logistik Andalan', 'PT Karya Tambang Nusantara', 'PT Duta Perkasa Mandiri', 'PT Cahaya Agro Persada', 'PT Bahtera Karya Utama', 'PT Makmur Tani Sejahtera', 'PT Harta Putra Santosa']
PLACES = ['Cirebon', 'Garut', 'Karawang', 'Kuningan', 'Indramayu', 'Pekanbaru', 'Pelalawan', 'Balikpapan', 'Samarinda', 'Palembang', 'Jambi', 'Medan', 'Makassar', 'Banjarmasin']
SCOPES = ['Pondasi', 'Erection', 'Sipil dan mekanikal', 'Land clearing', 'Hauling', 'Instalasi', 'Maintenance', 'Harvesting', 'Logistik kayu', 'Pengupasan lahan']
BRANDS = ['LiuGong', 'Hino', 'ISUZU', 'FAW', 'Shacman', 'XCMG', 'Komatsu', 'Hitachi', 'Sany', 'Scania']
FINCOS = ['BCA Finance', 'Mandiri Tunas Finance', 'Astra Credit Companies', 'SMFL', 'Komatsu Astra Finance', 'Radana Finance', 'MTF', 'ACC', 'SANF', 'BFI Finance']
LENDERS = ['Bank Mandiri', 'Bank BCA', 'Bank BNI', 'PT Astra Sedaya Finance (ACC)', 'PT Sinar Mas Multifinance', 'PT Mitsui Leasing Capital']
PEOPLE = ['Andi Saputra', 'Chen Wei', 'Putri Simanjuntak', 'Rudi Hartanto', 'Maya Anggraini', 'Hendra Wijaya', 'Ratna Kusumawati', 'Michael Tan', 'Siti Rahayu', 'Budi Santoso', 'Agus Pratama', 'Dewi Lestari', 'Yulia Hartono', 'Rahmat Hidayat']
SENT = ['Perusahaan berdiri sejak 2015 dan bergerak di bidang kontraktor sipil, elektrikal dan penyediaan alat berat untuk proyek infrastruktur energi di Jawa Barat.',
        'Proyek utama dibiayai pemilik proyek BUMN dengan pembayaran termin bulanan dan kontrak berjangka tiga tahun dengan opsi perpanjangan.',
        'Operasional dikelola tim berpengalaman dengan latar belakang logistik, hauling dan harvesting; manajemen menyatakan target 100 unit sampai akhir 2026.',
        'Rencana ekspansi mencakup 20 unit excavator LiuGong untuk proyek RAPP dan 30 unit untuk proyek Sinarmas dengan uang muka 20 persen dan tenor 36 bulan.',
        'Berdasarkan dokumen legal dan data keuangan, kondisi perusahaan sehat, rasio utang terhadap ekuitas 1,3 kali dan arus kas operasional positif dua tahun terakhir.',
        'Hasil pengecekan SLIK menunjukkan kolektibilitas 1 pada seluruh fasilitas aktif, tidak ada tunggakan, dan tidak ditemukan catatan negatif atas pengurus.',
        'Unit yang dibiayai akan digunakan untuk pekerjaan pembukaan lahan, pemuatan kayu dan pemeliharaan jalan angkut di area konsesi seluas 40.000 hektar.',
        'Mitigasi risiko berupa jaminan fidusia atas unit, asuransi all risk selama tenor, corporate guarantee dari induk perusahaan dan personal guarantee pemilik.']

_REF = [0]
def para(n, seed=0):
    """sentences with a running reference so no two fields share text (a real form rarely repeats a paragraph)"""
    r = random.Random(seed)
    out = []
    for _ in range(n):
        _REF[0] += 1
        out.append(f'{r.choice(SENT)[:-1]} (ref {_REF[0]}).')
    return ' '.join(out)

def rich(paras, bullets=0, seed=0):
    r = random.Random(seed)
    html = ''.join(f'<p>{para(2, seed + i)}</p>' for i in range(paras))
    if bullets:
        html += '<ul>' + ''.join(f'<li>{para(1, seed + 50 + k)}</li>' for k in range(bullets)) + '</ul>'
    return html

def chart(names, path_hint):
    """The group chart image: a holding with boxes and percentages."""
    w, h = 1000, 380
    im = Image.new('RGB', (w, h), 'white'); d = ImageDraw.Draw(im)
    try:
        f = ImageFont.truetype('C:/Windows/Fonts/arial.ttf', 17); fb = ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf', 19)
    except Exception:
        f = fb = ImageFont.load_default()
    d.rectangle([330, 20, 670, 90], outline='#1b365d', width=3); d.text((345, 28), names[0], fill='black', font=fb); d.text((345, 58), 'Holding Company 100%', fill='black', font=f)
    n = len(names) - 1
    for i, name in enumerate(names[1:]):
        x = 20 + i * (w - 40) // n; bw = (w - 40) // n - 14
        d.line([500, 90, 500, 150, x + bw // 2, 150, x + bw // 2, 200], fill='#1b365d', width=2)
        d.rectangle([x, 200, x + bw, 290], outline='#0f766e', width=3)
        d.text((x + 8, 208), name[:22], fill='black', font=fb); d.text((x + 8, 236), name[22:44], fill='black', font=f)
        d.text((x + 8, 262), f'Share {random.choice([60, 70, 80, 90, 100])}%', fill='black', font=f)
    d.text((20, 335), f'Chart: {path_hint}', fill='#555555', font=f)
    buf = io.BytesIO(); im.save(buf, 'PNG')
    return 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode()

def project_groups(count, per, seed):
    r = random.Random(seed)
    return [{'id': f'g{seed}-{g}', 'headName': f'Proyek {r.choice(["PLN", "Pertamina", "RAPP", "Sinarmas", "PGE", "Adaro"])} {r.choice(PLACES)} {g + 1}',
             'projects': [{'id': f'p{seed}-{g}-{p}', 'projectName': f'Paket {r.randint(1, 90)}-{r.randint(91, 180)}', 'location': r.choice(PLACES), 'scope': r.choice(SCOPES)} for p in range(per)]} for g in range(count)]

def build(size):
    S = {'S': dict(g=1, per=2, paras=1, ms=2, units=2, lenders=1, sugg=2, comp=2, sig=3, ubo=1, bul=1, long=1),
         'M': dict(g=2, per=3, paras=2, ms=6, units=4, lenders=3, sugg=5, comp=5, sig=4, ubo=3, bul=3, long=2),
         'L': dict(g=3, per=4, paras=4, ms=12, units=6, lenders=4, sugg=7, comp=7, sig=6, ubo=4, bul=5, long=4),
         'XL': dict(g=4, per=6, paras=8, ms=22, units=10, lenders=6, sugg=10, comp=9, sig=9, ubo=6, bul=8, long=7)}[size]
    z = S
    seed = {'S': 1, 'M': 2, 'L': 3, 'XL': 4}[size]
    cur, hist, inv = project_groups(z['g'], z['per'], seed), project_groups(max(1, z['g'] - 1), z['per'], seed + 10), project_groups(max(1, z['g'] - 1), z['per'], seed + 20)
    heads = [g['headName'] for g in cur + hist + inv]
    kinds = [('current', cur), ('history', hist), ('investment', inv)]
    reviews = {}
    for kind, groups in kinds:
        for gi, g in enumerate(groups):
            key = f'{kind}_{chr(65 + gi)}'
            has = (gi + len(kind)) % 3 != 0
            reviews[key] = {'id': key, 'entityName': g['headName'], 'hasRecord': has, 'noRecordRemarks': '' if has else rich(1, 0, seed + gi),
                            'lenderExposures': [{'lender': random.choice(LENDERS), 'plafond': str(random.randint(5, 90) * 100000000), 'rate': f'{random.randint(6, 13)}.{random.randint(0, 9)}', 'notes': ''} for _ in range(z['lenders'])] if has else [],
                            'pefindoNotes': rich(1, 1, seed + gi) if has else '', 'pefindoTerms': rich(1, 0, seed + gi + 5) if has and gi % 2 == 0 else ''}
    company = COMPANIES[seed]
    form = {
        'preAnalysisNo': f'0{seed}4/PREANA/MKT/XII/2026', 'preAnalysisDate': '2026-12-04', 'customerProjectName': company, 'taxId': f'03123456701{seed}000', 'fapNumber': f'0{seed}4/AF/XII/2026',
        'leadSource': 'Dealer', 'customerArea': 'Kota Administrasi Jakarta Selatan, Daerah Khusus Ibukota Jakarta', 'dealerPic': 'Andi Saputra (PT Trakindo Utama)', 'lmiPic': 'Chen Wei', 'lfiPic': 'Putri Simanjuntak', 'customerPic': 'Rudi Hartanto (Director)',
        'equity': '3800000000', 'paidUpCapital': '2000000000', 'sourceOfRepayment': 'Pembayaran termin proyek PLN dan Pertamina',
        'projectName': 'Pembangunan jaringan transmisi 150 kV Jawa Barat', 'projectLocation': ', '.join(PLACES[:3 + z['g']]), 'projectAddress': 'Jl. Gatot Subroto Kav. 21, Jakarta Selatan 12930',
        'currentProjects': cur, 'historyProjects': hist, 'investmentProjectPlans': inv,
        'customerRole': rich(z['long'], z['bul'], seed + 1), 'otherContractors': rich(1, 0, seed + 2), 'projectOwner': rich(1, 0, seed + 3), 'projectOwnerMainBusiness': 'Pengembangan pembangkit listrik tenaga surya dan transmisi',
        'bowheerInfo': rich(z['long'], 0, seed + 4), 'projectStatus': 'OTHERS', 'projectStatusRemarks': 'Tahap pekerjaan pondasi dan mobilisasi alat', 'investmentPlanSelected': ['TENOR', 'RATE', 'DOWN-PAYMENT'],
        'investmentPlanRemarks': {'TENOR': '36 bulan', 'RATE': 'floating 9,5 persen', 'DOWN-PAYMENT': '20 persen dari nilai unit'}, 'financingSchemeRequested': rich(1, z['bul'], seed + 5),
        'uboInfo': [{'id': f'u{i}', 'name': PEOPLE[(i + 3) % len(PEOPLE)], 'dateOfBirth': f'19{60 + i * 3}-0{1 + i % 9}-{10 + i}'} for i in range(z['ubo'])],
        'companyBackground': rich(z['paras'], z['bul'], seed + 6), 'showUboInformation': True, 'uboInformation': rich(max(1, z['paras'] // 2), z['bul'], seed + 7),
        'groupStructureImage': chart([company] + [h[:44] for h in heads[:4]], size),
        'milestones': [{'year': str(2015 + i % 12) if i < 12 else f'Q{i % 4 + 1} 20{20 + i % 6}', 'milestone': f'{company} tahap {i + 1}: {para(1 + (i % 3), seed + i)}'} for i in range(z['ms'])],
        'existingFincoBackup': 'Bank Mandiri, BCA, ACC, SANF, MTF, SMFL',
        'equipmentJobFit': 'Excavator dan dump truck sesuai untuk pekerjaan tanah tower dan pembukaan lahan', 'utilizationDuration': rich(z['long'], 0, seed + 8),
        'unitComposition': [{'kategoriAset': 'Heavy Equipment' if i % 2 == 0 else 'Truck', 'brand': BRANDS[i % len(BRANDS)], 'type': 'XL', 'qty': 2 + i * 3} for i in range(z['units'])],
        'priorLiugongExperience': rich(1, 0, seed + 9), 'serviceAgreementFmc': 'Ya, FMC 3 tahun dengan LMI dan garansi standar',
        'deliveryStatus': 'Delivered', 'deliveryDate': '2026-11-20', 'qaIlinkComment': 'iLink GPS performance baik', 'qaDocumentName': 'pre_analysis_sample.pdf', 'qaConclusion': rich(z['long'], 0, seed + 10),
        'dealerCheck': rich(1, 0, seed + 11), 'topDealerToCustomer': '30 hari setelah serah terima unit', 'topLmiToDealer': '14 hari', 'lmiArCheck': rich(1, 0, seed + 12), 'slikPefindoHighlight': 'Dicek per 4 Desember 2026 melalui Pefindo dan SLIK OJK',
        'entitySlikReviews': reviews, 'applicantPefindoCheck': 'Entitas baru berdiri, belum ada catatan SLIK',
        'goodProject': True, 'goodProjectNote': 'Proyek BUMN dengan kontrak jelas dan termin bulanan', 'goodCustomer': size != 'M', 'goodCustomerNote': 'Track record pembayaran baik pada seluruh fasilitas',
        'briefNote': rich(z['long'], z['bul'], seed + 13), 'recommendation': 'RECOMMENDED-TO-FULL-DOCUMENTATION' if size != 'M' else 'NOT-RECOMMENDED-FULL-DOCUMENTATION',
        'suggestions': [f'Jaminan fidusia atas unit nomor {i + 1} dan asuransi all risk selama tenor kredit' for i in range(z['sugg'])],
        'competitionTable': [{'finco': FINCOS[i % len(FINCOS)], 'rate': f'{8 + i % 4}.{25 * (i % 4)}', 'purpose': ['Investasi', 'Modal kerja', 'HE', 'Truck'][i % 4]} for i in range(z['comp'])],
        'signatureDate': '2026-12-04',
        'signatories': [{'id': f's{i}', 'role': ['Propose by :', 'Reviewed by :', 'Approved by :'][i % 3], 'name': PEOPLE[(i * 2) % len(PEOPLE)], 'position': ['Account Officer, PT LiuGong Finance Indonesia', 'Credit Analyst', 'Head of Credit Division'][i % 3], 'date': ''} for i in range(z['sig'])],
    }
    return form

for size in ['S', 'M', 'L', 'XL']:
    json.dump({'form': build(size)}, open(os.path.join(OUT, f'data_{size}.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
    print('data', size)
