# pyre-ignore-all-errors
# pyrefly: ignore-errors
# type: ignore
"""Shared OCR utilities: Tesseract fallback, Wilayah DB lookup, Indonesian name spacing, custom targets."""
import os
import re
import sys
from typing import Any, Dict, List

try:
    from app.services.ocr_engine import OCREngine  # type: ignore
    OCR_AVAILABLE = True
except Exception as e:
    print(f"[!] Warning: Could not import OCR modules: {e}", file=sys.stderr)
    OCR_AVAILABLE = False

try:
    import pytesseract  # type: ignore
    if os.environ.get("TESSERACT_CMD"):
        pytesseract.pytesseract.tesseract_cmd = os.environ["TESSERACT_CMD"]
    TESSERACT_AVAILABLE = True
except Exception as error:
    print(f"[!] Warning: Pytesseract init error: {error}", file=sys.stderr)
    TESSERACT_AVAILABLE = False

class TesseractEngine:
    @classmethod
    def process_image(cls, img) -> list:
        if OCR_AVAILABLE:
            try:
                b = OCREngine.process_image(img)
                if b and len(b) > 0:
                    return b
            except Exception as e:
                print(f"[!] RapidOCR error in TesseractEngine: {e}")
        if not TESSERACT_AVAILABLE:
            return []
        try:
            import cv2  # type: ignore
            h, w = img.shape[:2]
            target_w = 1400
            scale = target_w / float(w) if w < target_w else 1.0
            work_img = img
            if scale > 1.0:
                work_img = cv2.resize(img, (0, 0), fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)

            d = pytesseract.image_to_data(work_img, config='--psm 6', output_type=pytesseract.Output.DICT, timeout=TESSERACT_TIMEOUT_SECONDS)
            lines = {}
            n = len(d['text'])
            for i in range(n):
                txt = str(d['text'][i]).strip()
                if not txt:
                    continue
                key = (d['block_num'][i], d['par_num'][i], d['line_num'][i])
                if key not in lines:
                    lines[key] = {
                        'words': [],
                        'x_min': d['left'][i],
                        'y_min': d['top'][i],
                        'x_max': d['left'][i] + d['width'][i],
                        'y_max': d['top'][i] + d['height'][i],
                        'confs': []
                    }
                line = lines[key]
                line['words'].append(txt)
                line['x_min'] = min(line['x_min'], d['left'][i])
                line['y_min'] = min(line['y_min'], d['top'][i])
                line['x_max'] = max(line['x_max'], d['left'][i] + d['width'][i])
                line['y_max'] = max(line['y_max'], d['top'][i] + d['height'][i])
                try:
                    conf_val = float(d['conf'][i])
                    if conf_val > 0:
                        line['confs'].append(conf_val)
                except:
                    pass

            boxes = []
            for idx, (k, l) in enumerate(lines.items()):
                text = ' '.join(l['words'])
                conf = round(sum(l['confs']) / len(l['confs']) / 100.0, 4) if l['confs'] else 0.85
                x_min = float(l['x_min']) / scale
                y_min = float(l['y_min']) / scale
                x_max = float(l['x_max']) / scale
                y_max = float(l['y_max']) / scale
                boxes.append({
                    'id': idx + 1,
                    'text': text,
                    'confidence': conf,
                    'box': [[x_min, y_min], [x_max, y_min], [x_max, y_max], [x_min, y_max]],
                    'x_min': x_min,
                    'y_min': y_min,
                    'x_max': x_max,
                    'y_max': y_max,
                    'field_mapping': None
                })
            if not boxes and OCR_AVAILABLE:
                return OCREngine.process_image(img)
            return boxes
        except Exception as err:
            print(f"[!] Tesseract processing error, falling back to RapidOCR: {err}")
            return OCREngine.process_image(img) if OCR_AVAILABLE else []

def _load_backend_env():
    """Loads DB_* variables from apps/backend/.env if not already present in the process environment."""
    if os.environ.get('DB_NAME'):
        return
    env_path = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '.env'))
    if os.path.isfile(env_path):
        with open(env_path, encoding='utf-8') as f:
            for raw_line in f:
                line = raw_line.strip()
                if not line or line.startswith('#') or '=' not in line:
                    continue
                k, v = line.split('=', 1)
                os.environ.setdefault(k.strip(), v.strip())


_DB_CONN = None
_DB_TIMEOUT_SECONDS = 10
TESSERACT_TIMEOUT_SECONDS = int(os.environ.get("OCR_TESSERACT_TIMEOUT", "30") or 30)


def crm_table_prefix() -> str:
    """The CRM table prefix, from CRM_TABLE_PREFIX (the API passes its CRM_PREFIX), default crm_. Validated: it is put into SQL text."""
    prefix = os.environ.get('CRM_TABLE_PREFIX')
    if prefix is None:
        prefix = 'crm_'
    if not re.fullmatch(r'[A-Za-z0-9_]*', prefix):
        raise RuntimeError('CRM_TABLE_PREFIX is not valid: use letters, digits and underscores only.')
    return prefix


def _new_db_conn():
    import pymysql  # type: ignore
    _load_backend_env()
    user, password = os.environ.get('DB_USER'), os.environ.get('DB_PASSWORD')
    if not user or password is None:
        raise RuntimeError('Database credentials are missing: set DB_USER and DB_PASSWORD for the OCR worker.')
    return pymysql.connect(
        host=os.environ.get('DB_HOST', '127.0.0.1'),
        port=int(os.environ.get('DB_PORT', '3306')),
        user=user,
        password=password,
        database=os.environ.get('DB_NAME', 'crm_liugong'),
        connect_timeout=_DB_TIMEOUT_SECONDS,
        read_timeout=_DB_TIMEOUT_SECONDS,
        write_timeout=_DB_TIMEOUT_SECONDS,
    )


def get_db_conn():
    """One connection per process, reused between calls; a dead one is replaced. Uses the same DB_* variables as the API. Never close it."""
    global _DB_CONN
    if _DB_CONN is not None:
        try:
            _DB_CONN.ping(reconnect=True)
            return _DB_CONN
        except Exception:
            try:
                _DB_CONN.close()
            except Exception:
                pass
            _DB_CONN = None
    _DB_CONN = _new_db_conn()
    return _DB_CONN


class _PrefixedCursor:
    """Cursor wrapper: {P} in the SQL text becomes the CRM table prefix (a table name cannot be a query parameter)."""

    def __init__(self, cursor, prefix: str):
        self._cursor, self._prefix = cursor, prefix

    def execute(self, sql, args=None):
        return self._cursor.execute(sql.replace('{P}', self._prefix), args)

    def __getattr__(self, name):
        return getattr(self._cursor, name)


def _drop_db_conn():
    global _DB_CONN
    try:
        if _DB_CONN is not None:
            _DB_CONN.close()
    except Exception:
        pass
    _DB_CONN = None


def _wilayah_row_fits(row, city: str | None = "", province: str | None = "") -> bool:
    """False when a master-data row (village, postal, district, city, province) contradicts the city or province already read from the document.
    An empty city or province never contradicts anything."""
    import re

    clean = lambda s: re.sub(r'[^A-Z0-9]', '', str(s or '').upper())
    bare = lambda s: re.sub(r'^(?:KOTAADMINISTRASI|KOTAADM|KABUPATEN|KOTA|KAB)', '', clean(s))
    for known, found in ((city, row[3]), (province, row[4])):
        k, f = bare(known), bare(found)
        if not k or not f or k == f or k in f or f in k:
            continue
        if 'JAKARTA' in k and 'JAKARTA' in f:  # "DKI Jakarta" is "Daerah Khusus Ibukota Jakarta"
            continue
        return False
    return True


def _lookup_wilayah_db(raw_kec: str = "", raw_kel: str = "", raw_pos: str = ""):
    """Resolves (village, postal_code, district, city, province) against the master_* CRM tables (prefix from CRM_TABLE_PREFIX)."""
    import re
    import difflib

    clean_w = lambda s: re.sub(r'[^A-Z0-9]', '', str(s or '').upper())
    c_kec, c_kel, c_pos = clean_w(raw_kec), clean_w(raw_kel), clean_w(raw_pos)
    if not (c_kec or c_kel or c_pos):
        return None

    base_select = """
        SELECT v.name, p.postal_code, d.name, c.name, pr.name
        FROM {P}master_villages v
        JOIN {P}master_districts d ON v.district_id = d.id
        JOIN {P}master_cities c ON d.city_id = c.id
        JOIN {P}master_provinces pr ON c.province_id = pr.id
        LEFT JOIN {P}master_postal_codes p ON p.village_id = v.id
    """
    prefix = crm_table_prefix()
    conn = get_db_conn()
    try:
        with conn.cursor() as raw_cur:
            cur = _PrefixedCursor(raw_cur, prefix)
            row = None
            if c_kec and c_kel:
                cur.execute(
                    base_select + """
                    WHERE REPLACE(UPPER(d.name), ' ', '') = %s
                      AND REPLACE(UPPER(v.name), ' ', '') = %s
                    LIMIT 1
                    """,
                    (c_kec, c_kel),
                )
                row = cur.fetchone()
            if not row and c_pos and c_kec:
                cur.execute(
                    base_select + """
                    WHERE p.postal_code = %s
                      AND REPLACE(UPPER(d.name), ' ', '') = %s
                    LIMIT 1
                    """,
                    (c_pos, c_kec),
                )
                row = cur.fetchone()
            if not row and c_pos:
                cur.execute(base_select + " WHERE p.postal_code = %s LIMIT 1", (c_pos,))
                row = cur.fetchone()
            if not row and c_kec:
                cur.execute("""
                    SELECT NULL, NULL, d.name, c.name, pr.name
                    FROM {P}master_districts d
                    JOIN {P}master_cities c ON d.city_id = c.id
                    JOIN {P}master_provinces pr ON c.province_id = pr.id
                    WHERE REPLACE(UPPER(d.name), ' ', '') = %s
                    LIMIT 1
                """, (c_kec,))
                row = cur.fetchone()
            if not row and c_kel:
                cur.execute(
                    base_select + " WHERE REPLACE(UPPER(v.name), ' ', '') = %s LIMIT 1",
                    (c_kel,),
                )
                row = cur.fetchone()

            if not row and (c_kec or c_kel):
                cur.execute("""
                    SELECT d.id, d.name, c.name, pr.name
                    FROM {P}master_districts d
                    JOIN {P}master_cities c ON d.city_id = c.id
                    JOIN {P}master_provinces pr ON c.province_id = pr.id
                """)
                all_kecs = cur.fetchall()
                scored_kecs = []
                if c_kec:
                    for k_id, k_name, c_name, pr_name in all_kecs:
                        clean_k = clean_w(k_name)
                        score = difflib.SequenceMatcher(None, c_kec, clean_k).ratio()
                        if score >= 0.70:
                            scored_kecs.append((score, k_id, k_name, c_name, pr_name))
                scored_kecs.sort(key=lambda x: x[0], reverse=True)
                if scored_kecs:
                    best_k_score = scored_kecs[0][0]
                    top_kecs = [x for x in scored_kecs if x[0] >= best_k_score - 0.06][:6]
                    best_combo = None
                    best_combo_score = -1.0
                    for k_score, k_id, k_name, c_name, pr_name in top_kecs:
                        cur.execute("""
                            SELECT v.name, p.postal_code
                            FROM {P}master_villages v
                            LEFT JOIN {P}master_postal_codes p ON p.village_id = v.id
                            WHERE v.district_id = %s
                        """, (k_id,))
                        all_kels = cur.fetchall()
                        best_kel = None
                        best_v_score = 0.0
                        if c_kel:
                            for v_name, v_post in all_kels:
                                v_score = difflib.SequenceMatcher(None, c_kel, clean_w(v_name)).ratio()
                                if c_pos and v_post == c_pos:
                                    v_score += 0.25
                                if v_score > best_v_score:
                                    best_v_score = v_score
                                    best_kel = (v_name, v_post)
                        elif c_pos:
                            for v_name, v_post in all_kels:
                                if v_post == c_pos:
                                    best_kel = (v_name, v_post)
                                    best_v_score = 1.0
                                    break
                        matched_v = best_kel if best_kel and best_v_score >= 0.65 else None
                        combo_score = k_score + (best_v_score if matched_v else 0.0)
                        if combo_score > best_combo_score:
                            best_combo_score = combo_score
                            best_combo = (
                                matched_v[0] if matched_v else (all_kels[0][0] if len(all_kels) == 1 else None),
                                matched_v[1] if matched_v else (all_kels[0][1] if len(all_kels) == 1 else None),
                                k_name,
                                c_name,
                                pr_name,
                            )
                    row = best_combo
            return row
    except Exception:
        _drop_db_conn()  # the next call connects again
        raise



def normalize_alamat(raw: str) -> str:
    """Separates concatenated Indonesian address words (JL, street names, Roman numerals, No) with spaces."""
    if not raw:
        return ""
    s = raw.strip().upper()

    # Prefixes: JL / JALAN / GG / GANG / KP / DUSUN / BLOK / PERUM
    s = re.sub(r'^(JL|JALAN|GG|GANG|KP|KAMPUNG|DSN|DUSUN|KOMP|KOMPLEK|PERUM)(?=[A-Za-z])', r'\1 ', s)
    s = re.sub(r'^(JL|GG)\.?\s+', r'\1. ', s)
    s = re.sub(r'^(JL|GG)\.(?=\S)', r'\1. ', s)

    # Common Indonesian street tokens, administrative areas & regions
    keywords = [
        'BRIGJEN', 'MAYJEN', 'KOLONEL', 'KAPTEN', 'LETKOL', 'LETDA', 'LETTU', 'JENDERAL',
        'KATAMSO', 'SUDIRMAN', 'THAMRIN', 'GATOT', 'SUBROTO', 'AHMAD', 'YANI', 'DIPONEGORO',
        'VETERAN', 'PAHLAWAN', 'MERDEKA', 'MAJAPAHIT', 'HAYAM', 'WURUK', 'GAJAH', 'MADA',
        'IMAM', 'BONJOL', 'HASANUDDIN', 'PATTIMURA', 'KARTINI', 'ANTAPANI', 'KADIPATEN',
        'RAYA', 'BARU', 'TIMUR', 'BARAT', 'UTARA', 'SELATAN', 'TENGAH',
        'BLOK', 'KAVLING', 'KAV',
        'JAKARTA', 'KEBAYORAN', 'SELONG', 'DKI', 'BOGOR', 'DEPOK', 'TANGERANG', 'BEKASI',
        'SURABAYA', 'BANDUNG', 'SEMARANG', 'MEDAN', 'MAKASSAR', 'PALEMBANG'
    ]
    for kw in sorted(keywords, key=len, reverse=True):
        s = re.sub(rf'(?<=[A-Z])({kw})(?=[A-Z0-9,.\-\s]|$)', r' \1 ', s)
        s = re.sub(rf'^({kw})(?=[A-Z0-9])', r'\1 ', s)

    # RT / RW should only match when followed by digit or non-letter, never inside words like JAKARTA
    s = re.sub(r'(?<=[A-Za-z])(RT|RW)(?=\s*\d)', r' \1 ', s)
    s = re.sub(r'\b(RT|RW)(?=\d)', r'\1 ', s)

    # Roman numerals (only multi-character or with word boundary)
    roman_pattern = r'(?<=[A-Z\s])(VIII|VII|VI|III|II|IV|IX|XI|XII|XIII|XIV|XV|X)(?=(?:NO|NOMOR|\.|\d|\s|$))'
    s = re.sub(roman_pattern, r' \1 ', s)

    # Hyphens with spacing
    s = re.sub(r'\s*-\s*', ' - ', s)

    # Number prefixes (NO, NOMOR, NO.)
    s = re.sub(r'\b(JALAN|JLN|JL|GG|GANG|BLOK|KAV|KAVLING|RUKO|LT|LANTAI)(NOMOR|NO\.?)(?=\s*\d)', r'\1 \2', s)
    s = re.sub(r'(?<=[A-Za-z0-9])(?:NO|NOMOR|NO\.)(?=[A-Za-z0-9])', r' NO. ', s)
    s = re.sub(r'(?:NO|NOMOR)\s*O+(\d+)', r'NO. \1', s)
    s = re.sub(r'(?:NO|NOMOR)\.?(\d+)', r'NO. \1', s)

    # Separate letters from numbers: e.g. KAV.40-42 -> KAV. 40 - 42
    s = re.sub(r'(?<=[A-Za-z])\.?(\d+)', r' \1', s)
    s = re.sub(r'(\d+)(?=[A-Za-z])', r'\1 ', s)

    # Punctuation spacing
    s = re.sub(r'\s*,\s*', ', ', s)
    s = re.sub(r'\s*\.\s*', '. ', s)

    # Collapse multiple spaces
    s = re.sub(r'\s+', ' ', s).strip()
    return s


def segment_name(raw: str) -> str:
    """Separates concatenated names (e.g. MUHAMMADJAEHYUNADELARD) into space-separated words."""
    if not raw:
        return ""
    s = raw.strip().upper()
    if ' ' in s:
        # Check if any single token inside is still fused (>10 chars)
        tokens = [t.strip() for t in s.split() if t.strip()]
        new_tokens = []
        for t in tokens:
            if len(t) > 10:
                new_tokens.append(_split_concatenated_name(t))
            else:
                new_tokens.append(t)
        return " ".join(new_tokens)
    return _split_concatenated_name(s)


def _split_concatenated_name(text: str) -> str:
    text = text.upper()
    n = len(text)
    if n <= 3:
        return text

    NAME_VOCAB = {
        'MUHAMMAD', 'MOHAMMAD', 'MOHAMAD', 'MOCHAMMAD', 'MOCH', 'MOH', 'MUH',
        'JAEHYUN', 'ADELARD', 'ANGRENI', 'DIAH', 'PUTRI', 'PUTRA', 'SARI',
        'SETIAWAN', 'SANTOSO', 'WIJAYA', 'SUSANTO', 'HIDAYAT', 'PRATAMA',
        'KURNIAWAN', 'NUR', 'AHMAD', 'AGUS', 'BUDI', 'DEWI', 'DWI', 'EKO',
        'FAJAR', 'FITRI', 'HADI', 'HENDRA', 'INDRA', 'IWAN', 'JOKO', 'MEGA',
        'RATNA', 'RINI', 'RIZKI', 'RIZKY', 'SITI', 'SRI', 'SURYA', 'TRI',
        'UTAMI', 'WAHYU', 'WULAN', 'YULIA', 'YUSUF', 'FIRMANSYAH', 'LESTARI',
        'WIDODO', 'SAPUTRA', 'SAPUTRI', 'MAHENDRA', 'PERMANA', 'ANANDA',
        'RAMADHAN', 'RAMADHANI', 'SYAHPUTRA', 'GUNAWAN', 'SUKMA', 'KUSUMA',
        'HERMAWAN', 'WIBOWO', 'CAHYO', 'BAGUS', 'DIMAS', 'ALDI', 'ALVIN',
        'KEVIN', 'DAVID', 'DANIEL', 'MICHAEL', 'JONATHAN', 'CHRISTIAN',
        'RAHMAWATI', 'PURWANTO', 'SUPRIANTO', 'HERAWATI', 'NUGROHO', 'SULISTYO',
        'PURNOMO', 'KRISTIANTO', 'PRASETYO', 'SIMANJUNTAK', 'SIHOMBING', 'SIREGAR',
        'PANJAITAN', 'HUTAPEA', 'LUMBAN', 'TOBING', 'SITUMORANG', 'PASARIBU',
        'NASUTION', 'HARAHAP', 'LUBIS', 'BATUBARA', 'HASIBUAN', 'DAULAY',
        'CHANDRA', 'ISKANDAR', 'SUGIARTO', 'HARTONO', 'TANUWIJAYA', 'SURYADI'
    }

    # Greedy prefix matching first
    for name in sorted(NAME_VOCAB, key=len, reverse=True):
        if text.startswith(name) and len(text) > len(name):
            rest = text[len(name):]
            sub_rest = _split_concatenated_name(rest)
            return f"{name} {sub_rest}"

    # Suffix matching
    for name in sorted(NAME_VOCAB, key=len, reverse=True):
        if text.endswith(name) and len(text) > len(name):
            prefix = text[:-len(name)]
            sub_pref = _split_concatenated_name(prefix)
            return f"{sub_pref} {name}"

    return text


_INDO_NAME_SPLITTER = None


def get_indo_name_splitter():
    global _INDO_NAME_SPLITTER
    if _INDO_NAME_SPLITTER is not None:
        return _INDO_NAME_SPLITTER
    try:
        import wordninja  # type: ignore
        lm = wordninja.DEFAULT_LANGUAGE_MODEL
    except Exception:
        return None

    indo_names = [
        'supriadi', 'supriyadi', 'supri', 'candra', 'chandra', 'cahyono', 'cahyo', 'cahyani',
        'budi', 'santoso', 'wijaya', 'setiawan', 'kurniawan', 'pratama', 'putra', 'putri',
        'susanto', 'wahyudi', 'hidayat', 'lestari', 'wulandari', 'yulianti', 'sari', 'rahayu',
        'hermawan', 'gunawan', 'nugroho', 'saputra', 'saputri', 'utomo', 'kusuma', 'permana',
        'sukma', 'wibowo', 'purnomo', 'triono', 'mulyono', 'surya', 'dharma', 'agus', 'bambang',
        'joko', 'slamet', 'sugeng', 'eko', 'tri', 'catur', 'panca', 'hendra', 'indra', 'andi',
        'ahmad', 'muhammad', 'mochammad', 'abdul', 'siti', 'nur', 'dewi', 'sri', 'ratna', 'ratih',
        'maulana', 'fauzi', 'firmansyah', 'hakim', 'arifin', 'anwar', 'hasan', 'husen', 'ismail',
        'ibrahim', 'yusuf', 'ridwan', 'rusdi', 'rizki', 'rizky', 'fajar', 'bayu', 'dimas', 'bagus',
        'gilang', 'rendy', 'randy', 'febri', 'april', 'septian', 'okta', 'novi', 'desi', 'dian',
        'lia', 'rina', 'rini', 'tini', 'yanti', 'yani', 'wati', 'nurhayati', 'sulastri', 'suhartini',
        'sumiati', 'widodo', 'permata', 'kusuma', 'hartono', 'susila', 'susilo', 'mulyadi',
        'subagyo', 'suharto', 'sukarno', 'habibie', 'yudhoyono', 'megawati', 'kartika', 'anggraini',
        'novita', 'fitri', 'fitria', 'ramadhan', 'syahputra', 'lubis', 'nasution', 'siregar', 'harahap',
        'pasaribu', 'sinaga', 'simanjuntak', 'hutapea', 'sitompul', 'marpaung', 'panjaitan', 'tanjung',
        'manurung', 'simatupang', 'sitorus', 'hasibuan', 'daulay', 'batubara', 'pane', 'pulungan'
    ]
    for w in indo_names:
        lm._wordcost[w.lower()] = 3.0
        if len(w) > lm._maxword:
            lm._maxword = len(w)
    _INDO_NAME_SPLITTER = lm
    return _INDO_NAME_SPLITTER


def respace_glued_name(raw_name: str) -> str:
    if not raw_name:
        return ""
    import re
    s = raw_name.strip()
    if ' ' in s or len(s) < 7:
        return s
    # CamelCase like SupriadiCandraCahyono
    if re.search(r'[a-z][A-Z]', s):
        return re.sub(r'(?<=[a-z])(?=[A-Z])', ' ', s).strip()
    # All uppercase glued name
    splitter = get_indo_name_splitter()
    if splitter:
        try:
            parts = splitter.split(s)
            if len(parts) > 1 and all(len(p) >= 2 for p in parts):
                return " ".join(parts).upper()
        except Exception:
            pass
    return s



def respace_glued(text: str) -> str:
    """Puts the spaces back in a line the OCR returned glued ("jl.PerakBaratNo.85,KotaSurabaya" -> "jl. Perak Barat No. 85, Kota Surabaya").
    Lines that already have normal spaces are returned unchanged."""
    import re

    t = str(text or '')
    t = re.sub(r',(?=[A-Za-z])', ', ', t)
    t = re.sub(r'\bKode\s*P[o0]s\s*:?\s*(?=\d{5}\b)', 'Kode Pos: ', t, flags=re.IGNORECASE)
    if not re.search(r'[a-z][A-Z][a-z]', t):
        return t
    t = re.sub(r'(?<=[a-z])(?=[A-Z])', ' ', t)
    t = re.sub(r'(?<=[A-Za-z])\.(?=[A-Za-z0-9])', '. ', t)
    t = re.sub(r'(?<=:)(?=[A-Za-z0-9])', ' ', t)
    t = re.sub(r'\bKode\s*P[o0]s\s*:?\s*(?=\d{5}\b)', 'Kode Pos: ', t, flags=re.IGNORECASE)
    return re.sub(r'\s+', ' ', t).strip()



def extract_custom_targets(full_text: str, custom_targets: List[str]) -> Dict[str, Any]:
    """
    Dynamically extracts user-configured custom fields from document text.
    Searches via key-value patterns, colon delimiters, and contextual proximity.
    """
    results: Dict[str, Any] = {}
    if not custom_targets:
        return results

    lines = [line.strip() for line in full_text.splitlines() if line.strip()]

    for target in custom_targets:
        target_clean = target.strip()
        if not target_clean:
            continue

        found_val = None
        target_lower = target_clean.lower()

        # Strategy 1: Direct key-value regex (e.g. "Target : Value" or "Target = Value")
        escaped = re.escape(target_clean)
        pattern = rf'(?:^|[\r\n\t|;])\s*{escaped}\s*[:=\-–]\s*([^\r\n|;]+)'
        match = re.search(pattern, full_text, re.IGNORECASE)
        if match:
            found_val = match.group(1).strip()

        # Strategy 2: Line by line search
        if not found_val:
            for i, line in enumerate(lines):
                line_lower = line.lower()
                if target_lower in line_lower:
                    if ":" in line:
                        parts = line.split(":", 1)
                        if target_lower in parts[0].lower() and len(parts) > 1 and parts[1].strip():
                            found_val = parts[1].strip()
                            break
                    elif "=" in line:
                        parts = line.split("=", 1)
                        if target_lower in parts[0].lower() and len(parts) > 1 and parts[1].strip():
                            found_val = parts[1].strip()
                            break
                    elif i + 1 < len(lines):
                        # Value is on the next line
                        next_line = lines[i + 1].strip()
                        if len(next_line) > 0 and len(next_line) < 150:
                            found_val = next_line
                            break

        # Strategy 3: Heuristic inline search (e.g., "Target sebesar Rp 50.000.000" or "Target pada 2026-10-15")
        if not found_val:
            inline_match = re.search(rf'{escaped}\s+(?:adalah|sebesar|yaitu|pada|di|sebanyak)?\s*([A-Za-z0-9\s.,\-\/]+)', full_text, re.IGNORECASE)
            if inline_match:
                candidate = inline_match.group(1).strip()
                # Keep candidate concise (up to first sentence punctuation or 60 chars)
                candidate = candidate.split('.')[0].split(',')[0].strip()
                if len(candidate) > 2:
                    found_val = candidate

        results[target_clean] = found_val if found_val else "Tidak terdeteksi"

    return results

def extract_key_insights(full_text: str) -> Dict[str, Any]:
    """
    Extracts high-level executive insights from any document:
    - Summary
    - Key Dates
    - Financial / Monetary Values
    - Key Action Items & Recommendations
    - Contacts / Emails / Phone numbers
    """
    lines = [line.strip() for line in full_text.splitlines() if line.strip()]

    # 1. Executive Summary: First 2-3 substantive paragraphs
    summary_paragraphs: List[str] = []
    for line in lines:
        if len(line) > 50 and not line.startswith(("#", "[", "|", "Slide")):
            summary_paragraphs.append(line)
            if len(summary_paragraphs) >= 2:
                break
    summary = " ".join(summary_paragraphs) if summary_paragraphs else (lines[0] if lines else "Dokumen diproses.")

    # 2. Key Dates
    date_pattern = r'\b(\d{1,2}[-\/]\d{1,2}[-\/]\d{4}|\d{4}[-\/]\d{1,2}[-\/]\d{1,2}|\d{1,2}\s+(?:Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember|January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4})\b'
    dates = list(dict.fromkeys(re.findall(date_pattern, full_text, re.IGNORECASE)))[:5]

    # 3. Monetary Amounts
    money_pattern = r'\b((?:Rp|IDR|\$|USD)\.?\s*[\d.,]+(?:\s*(?:juta|miliar|ribu|million|billion))?)\b'
    amounts = list(dict.fromkeys(re.findall(money_pattern, full_text, re.IGNORECASE)))[:8]

    # 4. Action Items & Key Points
    action_items: List[str] = []
    for line in lines:
        lower = line.lower()
        if any(k in lower for k in ["harus", "wajib", "action", "tugas", "deadline", "rekomendasi", "kesimpulan", "target", "follow up", "catatan:"]):
            clean_item = re.sub(r'^[•\-\*\d\.\)]\s*', '', line).strip()
            if 10 < len(clean_item) < 200:
                action_items.append(clean_item)
            if len(action_items) >= 6:
                break

    # 5. Contacts (Email, Phone)
    emails = list(dict.fromkeys(re.findall(r'\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b', full_text)))[:4]
    phones = list(dict.fromkeys(re.findall(r'\b(?:\+62|08|628)\d{8,12}\b', full_text)))[:4]

    # 6. Key-Value Pairs
    kv_pairs: Dict[str, str] = {}
    for line in lines:
        if ":" in line and not line.startswith("http"):
            parts = line.split(":", 1)
            k = parts[0].strip()
            v = parts[1].strip()
            if 2 < len(k) < 35 and 1 < len(v) < 100:
                kv_pairs[k] = v
            if len(kv_pairs) >= 10:
                break

    return {
        "summary": summary,
        "detected_dates": dates,
        "detected_amounts": amounts,
        "action_items": action_items,
        "contacts": {
            "emails": emails,
            "phones": phones
        },
        "key_value_pairs": kv_pairs
    }

