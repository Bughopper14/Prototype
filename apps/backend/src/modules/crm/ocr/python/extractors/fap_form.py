"""
Entry point of the signed FAP: the whole form read cell by cell (fap_cells), with the main fields derived from those cells
under the names the comparison already uses. When the table lines cannot be followed (a strongly distorted photo) the
template-aligned reader is used instead.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

from extractors.fap_cells import read_fap_cells
from limits import DocumentTooLarge, scrub_paths
from extractors.fap_template_align import (
    _normalize_currency, _normalize_date, _normalize_method, _normalize_payment, _parse_number, extract_fap_aligned,
)


# main fields whose sheet cell has another name
SHEET_CELL = {"picPosition": "position", "picPhone": "phone", "picAddress": "currentAddress", "financingValue": "prop-val",
              "financingMethod": "prop-method", "applicationSource": "prop-app-source"}


def _main_fields(cells: Dict[str, str]) -> Dict[str, Any]:
    def value(key: str) -> str:
        return re.sub(r"\s+", " ", cells.get(f"fap-cell-{key}", "")).strip()

    def ticked(options) -> str:
        found = [code for key, code in options if cells.get(f"fap-cell-{key}")]
        return found[0] if len(found) == 1 else " / ".join(found)

    digits = lambda key: re.sub(r"\D", "", value(key))
    location = value("locationStatus")
    # the blank form prints both choices as a placeholder
    if "milik" in location.lower() and "sewa" in location.lower():
        location = ""

    method = _normalize_method(value("prop-method"))
    column = {"FINANCIAL-LEASE": "fl", "SALE-AND-LEASE-BACK": "slb", "INSTALLMENT-FINANCING": "if"}.get(method)
    if column is None:  # no method printed: the terms column that is filled in
        column = max(("fl", "slb", "if"), key=lambda c: sum(bool(value(f"tc-{c}-{k}")) for k in ("curr", "rate", "tenor", "payment")))
    term = lambda key: value(f"tc-{column}-{key}")

    return {
        "fapNumber": value("fapNumber"),
        "applicationDate": _normalize_date(value("applicationDate")),
        "branchCode": value("branchCode").replace(" ", ""),
        "customerStatus": ticked((("custNew", "NEW"), ("custExisting", "EXISTING"))),
        "companyType": ticked((("corporate", "CORPORATE"), ("commercial", "COMMERCIAL"), ("micro", "MICRO"), ("liugongUser", "LIUGONG-USER"))),
        "companyName": value("companyName"),
        "nib": digits("nib"),
        "npwp": value("npwp").replace(" ", ""),
        "establishmentActNo": value("establishmentActNo"),
        "establishmentDate": _normalize_date(value("establishmentDate")),
        "experienceYears": digits("experienceYears"),
        "experienceMonths": digits("experienceMonths"),
        "latestDeedNo": value("latestDeedNo"),
        "latestDeedDate": _normalize_date(value("latestDeedDate")),
        "companyAddress": value("companyAddress"),
        "rt": "",
        "rw": "",
        "city": value("city"),
        "province": value("province"),
        "postalCode": digits("postalCode"),
        "phoneFax": value("phoneFax"),
        "email": value("email").replace(" ", ""),
        "website": value("website").replace(" ", ""),
        "mainBusiness": value("mainBusiness"),
        "repaymentSource": value("repaymentSource"),
        "locationStatus": location,
        "picName": value("picName"),
        "picPosition": value("position"),
        "picPhone": value("phone"),
        "picEmail": value("picEmail").replace(" ", ""),
        "picAddress": value("currentAddress"),
        "picCity": value("picCity"),
        "picProvince": value("picProvince"),
        "picPostalCode": digits("picPostalCode"),
        "financingValue": _parse_number(value("prop-val")) if value("prop-val") else "",
        # only the installment column prints a down payment; None = not on this form, so not compared
        "downPaymentValue": (_parse_number(value("tc-if-dp")) if value("tc-if-dp") else "") if column == "if" else None,
        "securityDeposit": value("tc-fl-deposit") or value("tc-slb-deposit"),
        "tenorMonths": _parse_number(term("tenor")) if term("tenor") else "",
        "facilityPurpose": term("purpose"),
        "financingMethod": method,
        "interestRate": _parse_number(term("rate")) if term("rate") else "",
        "paymentMethod": _normalize_payment(term("payment")),
        "applicationSource": value("prop-app-source"),
        "currency": _normalize_currency(term("curr")) if term("curr") else "",
        "stakeholders": [
            {"name": value(f"sh-{i}-name"), "position": value(f"sh-{i}-pos"), "shares": value(f"sh-{i}-shares"),
             "sharePercentage": value(f"sh-{i}-pct")}
            for i in range(8) if value(f"sh-{i}-name")
        ],
    }


# the fields printed on page 2 of the FAP (Facility Proposed and its terms)
PAGE_2_FIELDS = ("financingValue", "financingMethod", "applicationSource", "currency", "interestRate", "tenorMonths", "paymentMethod",
                 "facilityPurpose", "downPaymentValue", "securityDeposit")


def _without_missing_pages(aligned: Optional[Tuple[Dict[str, Any], int]]) -> Optional[Tuple[Dict[str, Any], int]]:
    """A page of the FAP that is not in the file is not read: its fields are left out and listed in `unread` (shown as Not read,
    never as a blank paper value), and `missingPages` names the page."""
    if aligned is None:
        return None
    out, pages = aligned
    found = out.pop("alignedPages", [1, 2])
    if 2 in found:
        return out, pages
    for key in PAGE_2_FIELDS:
        out[key] = None
    out["unread"] = [f"fap-cell-{SHEET_CELL.get(key, key)}" for key in PAGE_2_FIELDS]
    out["missingPages"] = [2]
    return out, pages


def extract_fap(path: Optional[Path], data: Optional[bytes] = None, filename: str = "", extra_checkboxes: Optional[list] = None) -> Optional[Tuple[Dict[str, Any], int]]:
    """(data, page count), or None when the file is not a FAP form."""
    try:
        read = read_fap_cells(path, data=data, filename=filename, extra_checkboxes=extra_checkboxes)
    except DocumentTooLarge:
        raise
    except Exception as error:  # the older reader still gets its chance
        sys.stderr.write(f"[fap-cells] failed: {scrub_paths(error)}\n")
        read = None
    if read is None:
        return _without_missing_pages(extract_fap_aligned(path, data=data, filename=filename))
    out = _main_fields(read["cells"])
    unread = read["unread"]
    if read["scanned"]:
        # on scans and phone photos the template-aligned reader is the more accurate one for the main fields; the cell
        # reader still gives every other cell
        aligned = extract_fap_aligned(path, data=data, filename=filename)
        if aligned is not None:
            found = {key: value for key, value in aligned[0].items() if value not in (None, "", []) and key not in ("raw_text", "alignedPages")}
            out.update(found)
            read_now = {f"fap-cell-{SHEET_CELL.get(key, key)}" for key in found}
            unread = [cell for cell in unread if cell not in read_now]
    out["cells"] = read["cells"]
    out["unread"] = unread
    out["raw_text"] = "\n".join(v for v in read["cells"].values() if v)
    return out, read["pages"]
