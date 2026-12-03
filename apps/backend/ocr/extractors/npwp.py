"""NPWP (Indonesian Tax ID) OCR field extractor."""
import re
from typing import Any, Dict, List, Optional, Tuple
from app.schemas import NPWPSchema
from extractors.shared import extract_custom_targets, normalize_alamat, segment_name

def extract_npwp(
    boxes: List[Dict[str, Any]],
    custom_targets: Optional[List[str]] = None
) -> Tuple[NPWPSchema, List[Dict[str, Any]]]:
    """
    Specialized Indonesian NPWP (Nomor Pokok Wajib Pajak) Extractor.
    Extracts NPWP Number, Wajib Pajak Name, Address, KPP code, and Registration Date.
    """
    npwp = NPWPSchema()
    full_text = "\n".join([b.get("text", "") for b in boxes])

    # Sort boxes geometrically: top-to-bottom, then left-to-right
    boxes.sort(key=lambda b: (b.get("y_min", 0.0), b.get("x_min", 0.0)))

    npwp_idx = -1
    tgl_idx = -1

    # 1. NPWP Number (15 or 16 digit formatted or raw)
    npwp_pat = r'(\d{2}[.\s]?\d{3}[.\s]?\d{3}[.\s]?[0-9A-Z]{1}[-\s]?\d{3}[.\s]?\d{3})'
    for i, b in enumerate(boxes):
        txt = b.get("text", "")
        if re.match(r'^\s*NIK\b', txt, re.IGNORECASE):
            continue
        m = re.search(npwp_pat, txt)
        if m:
            raw_val = m.group(1).replace(" ", "")
            npwp.npwp_number = raw_val
            clean_num = re.sub(r'\D', '', raw_val)
            npwp.raw_npwp = clean_num
            if len(clean_num) >= 12:
                npwp.kpp = clean_num[9:12]
            npwp_idx = i
            b["field_mapping"] = "npwp_number"
            break

    # Fallback 15 or 16-digit number (excluding NIK lines)
    if not npwp.npwp_number:
        for i, b in enumerate(boxes):
            txt = b.get("text", "")
            if re.match(r'^\s*NIK\b', txt, re.IGNORECASE):
                continue
            m_num = re.search(r'(?:NPWP(?:16)?[:\uff1a\s]*)?(\d{4}[.\s]?\d{4}[.\s]?\d{4}[.\s]?\d{3,4}|\d{15,16})\b', txt, re.IGNORECASE)
            if m_num:
                clean_num = re.sub(r'\D', '', m_num.group(1))
                if len(clean_num) in (15, 16):
                    npwp.raw_npwp = clean_num
                    if len(clean_num) == 15:
                        npwp.npwp_number = f"{clean_num[:2]}.{clean_num[2:5]}.{clean_num[5:8]}.{clean_num[8]}-{clean_num[9:12]}.{clean_num[12:]}"
                        npwp.kpp = clean_num[9:12]
                    else:
                        npwp.npwp_number = f"{clean_num[:4]} {clean_num[4:8]} {clean_num[8:12]} {clean_num[12:]}"
                    npwp_idx = i
                    b["field_mapping"] = "npwp_number"
                    break

    # 1b. NIK (if printed on personal NPWP card)
    for b in boxes:
        txt = b.get("text", "")
        m_nik = re.search(r'\bNIK\b[\s:\uff1a?.\-=]*([0-9]{15,16})\b', txt, re.IGNORECASE)
        if m_nik:
            npwp.nik = m_nik.group(1)
            b["field_mapping"] = "nik"
            break

    # 2. Tanggal Terdaftar
    def _parse_tgl_terdaftar(raw_suffix: str) -> Optional[str]:
        s = re.sub(r'.*?TERDAFTAR[:;\uff1a\s\-=]*', '', raw_suffix, flags=re.IGNORECASE).strip()
        if not s:
            return None
        s_digits = (
            s.upper()
            .replace('O', '0')
            .replace('Q', '0')
            .replace('D', '0')
            .replace('I', '1')
            .replace('L', '1')
            .replace('|', '1')
            .replace('Z', '2')
            .replace('S', '5')
            .replace('B', '8')
        )
        m_std = re.search(r'(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})', s_digits)
        if m_std:
            d, mo, y = int(m_std.group(1)), int(m_std.group(2)), m_std.group(3)
            if len(y) == 2:
                y = f"20{y}" if int(y) < 50 else f"19{y}"
            if 1 <= d <= 31 and 1 <= mo <= 12:
                return f"{d:02d}-{mo:02d}-{y}"
        # Handles low-res compressed "11/" read as "1N" (e.g., "12/1N2O14" -> "12-11-2014")
        m_fused = re.search(r'(\d{1,2})[-/.](1)[NMHA]((?:19|20)\d{2})', s_digits)
        if m_fused:
            d, y = int(m_fused.group(1)), m_fused.group(3)
            if 1 <= d <= 31:
                return f"{d:02d}-11-{y}"
        return None

    tgl_pat = r'(?:TGL\s*TERDAFTAR|TANGGAL\s*TERDAFTAR|TERDAFTAR)[:\uff1a\s\-]*(.+)'
    for i, b in enumerate(boxes):
        txt = b.get("text", "")
        if re.search(r'TERDAFTAR', txt, re.IGNORECASE):
            tgl_idx = i
            parsed_tgl = _parse_tgl_terdaftar(txt)
            if not parsed_tgl and i + 1 < len(boxes):
                parsed_tgl = _parse_tgl_terdaftar(boxes[i + 1].get("text", ""))
                if parsed_tgl:
                    boxes[i + 1]["field_mapping"] = "tanggal_terdaftar"
            if parsed_tgl:
                npwp.tanggal_terdaftar = parsed_tgl
                b["field_mapping"] = "tanggal_terdaftar"
            break

    # 3. Name and Address between npwp_idx and tgl_idx
    address_lines = []
    name_found = False

    if npwp_idx != -1:
        end_bound = tgl_idx if tgl_idx != -1 else len(boxes)
        intermediate = boxes[npwp_idx + 1:end_bound]
        for b in intermediate:
            txt = b.get("text", "").strip()
            if not txt or any(junk in txt.lower() for junk in ["wisit", "sadar", "1,280", "1280", "pajak.go.id"]):
                continue
            if re.search(r'^\s*NIK\b|\bNIK\b[\s:\uff1a?.\-=]*\d{12,}', txt, re.IGNORECASE):
                m_nik_line = re.search(r'(\d{15,16})', txt)
                if m_nik_line and not npwp.nik:
                    npwp.nik = m_nik_line.group(1)
                continue
            if re.match(r'^\s*NPWP\s*16\b', txt, re.IGNORECASE):
                continue
            if re.search(r'(?:TGL|TANGGAL)?\s*TERDAFTAR\b', txt, re.IGNORECASE):
                continue
            if re.search(r'^(?:[KO]PP|PRATAMA|MADYA|KANWIL|KANTOR\s+PELAYANAN|DIREKTORAT|KEMENTERIAN)\b|(?:[KO]PP)\s*PRATAMA', txt, re.IGNORECASE):
                continue
            if not name_found:
                cleaned_name = re.sub(r'\b(PT|CV|UD|FA|PD)\.(?=[A-Za-z])', r'\1. ', txt)
                npwp.nama = segment_name(cleaned_name)
                b["field_mapping"] = "nama"
                name_found = True
            else:
                norm_line = normalize_alamat(txt)
                norm_line = re.sub(r'([A-Za-z]+)-([A-Za-z]+)', r'\1 - \2', norm_line)
                address_lines.append(norm_line)
                b["field_mapping"] = "alamat"

    if address_lines:
        npwp.alamat = ", ".join(address_lines)
        if len(address_lines) >= 3:
            npwp.kelurahan_kecamatan = address_lines[1]
            npwp.kota_provinsi = ", ".join(address_lines[2:])
        elif len(address_lines) == 2:
            parts = [p.strip() for p in address_lines[1].split(",") if p.strip()]
            if len(parts) >= 3:
                npwp.kelurahan_kecamatan = ", ".join(parts[:-1])
                npwp.kota_provinsi = parts[-1]
            elif len(parts) == 2:
                npwp.kelurahan_kecamatan = parts[0]
                npwp.kota_provinsi = parts[1]
            else:
                npwp.kelurahan_kecamatan = address_lines[1]

    # 4. Dynamic Custom Field Resolution
    if custom_targets:
        field_synonyms = {
            "npwp": npwp.npwp_number,
            "nomor npwp": npwp.npwp_number,
            "no npwp": npwp.npwp_number,
            "nama": npwp.nama,
            "nama wajib pajak": npwp.nama,
            "wajib pajak": npwp.nama,
            "alamat": npwp.alamat,
            "alamat wajib pajak": npwp.alamat,
            "kelurahan": npwp.kelurahan_kecamatan,
            "kecamatan": npwp.kelurahan_kecamatan,
            "kelurahan/kecamatan": npwp.kelurahan_kecamatan,
            "kota": npwp.kota_provinsi,
            "provinsi": npwp.kota_provinsi,
            "kota/provinsi": npwp.kota_provinsi,
            "kpp": npwp.kpp,
            "kantor pelayanan pajak": npwp.kpp,
            "kode kpp": npwp.kpp,
            "tanggal terdaftar": npwp.tanggal_terdaftar,
            "tgl terdaftar": npwp.tanggal_terdaftar,
            "terdaftar": npwp.tanggal_terdaftar,
            "nik": npwp.nik
        }

        custom_res = {}
        for target in custom_targets:
            norm_target = re.sub(r'[^a-zA-Z0-9\s/]', '', target).strip().lower()
            norm_target = re.sub(r'\s+', ' ', norm_target)
            if norm_target in field_synonyms and field_synonyms[norm_target]:
                custom_res[target] = field_synonyms[norm_target]
            else:
                matched = False
                for syn, val in field_synonyms.items():
                    if val and (syn in norm_target or norm_target in syn):
                        custom_res[target] = val
                        matched = True
                        break
                if not matched:
                    single_res = extract_custom_targets(full_text, [target])
                    custom_res[target] = single_res.get(target, "Tidak terdeteksi")

        npwp.custom_fields = custom_res

    return npwp, boxes

