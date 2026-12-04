"""Reads test-set files with the reader and writes md/preanalysis/test-set/_read_<name>.json: python read_files.py S_scan150.pdf S_photo.pdf ..."""
import json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pa_reader as r
BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'md', 'preanalysis', 'test-set')
for f in sys.argv[1:]:
    t0 = time.time()
    try:
        res = r.read_document(os.path.join(BASE, f))
    except Exception as e:
        print(f, 'ERROR', e, flush=True); continue
    name = os.path.splitext(f)[0]
    json.dump(res, open(os.path.join(BASE, f'_read_{name}.json'), 'w', encoding='utf8'), ensure_ascii=False)
    print(f, f"{time.time()-t0:.0f}s", res['quality'], flush=True)
