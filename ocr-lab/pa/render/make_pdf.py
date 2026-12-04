"""html of DigitalTwinDocument -> A4 pdf exactly as usePreAnalysisPrint prints it: python make_pdf.py in.html out.pdf [footer-text]"""
import re, sys
from playwright.sync_api import sync_playwright
CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
src, out = sys.argv[1], sys.argv[2]
html = open(src, encoding='utf8').read()
inner = re.sub(r'^<div[^>]*>', '', html, count=1)
inner = re.sub(r'</div>$', '', inner)
doc = f'''<!DOCTYPE html><html><head><meta charset="utf-8"><title>Pre-Analysis</title><style>
@page {{ size: A4 portrait; margin: 0; }}
* {{ box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }}
html, body {{ margin: 0 !important; padding: 0 !important; background: #ffffff !important; font-family: Arial, Helvetica, sans-serif !important; color: #000000 !important; font-size: 9pt; }}
.pre-analysis-print-wrapper {{ width: 100% !important; max-width: 100% !important; margin: 0 auto !important; padding: 8mm 10mm 10mm 10mm !important; border: none !important; box-shadow: none !important; transform: none !important; zoom: 1 !important; }}
table {{ width: 100% !important; border-collapse: collapse !important; page-break-inside: auto; }}
tr {{ page-break-inside: avoid !important; page-break-after: auto; }}
th, td {{ border: 1px solid #000000 !important; padding: 3px 5px !important; }}
img {{ max-width: 100% !important; height: auto !important; page-break-inside: avoid !important; }}
</style></head><body><div class="pre-analysis-print-wrapper">{inner}</div></body></html>'''
open(out.replace('.pdf', '.print.html'), 'w', encoding='utf8').write(doc)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, headless=True)
    pg = b.new_page()
    pg.set_content(doc, wait_until='load')
    pg.pdf(path=out, format='A4', margin={'top': '0', 'right': '0', 'bottom': '0', 'left': '0'}, print_background=True, prefer_css_page_size=True)
    b.close()
print('pdf', out)
