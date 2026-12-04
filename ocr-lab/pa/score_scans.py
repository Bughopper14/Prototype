"""Letter-level agreement of every scan variant with the text layer of the original: python score_scans.py original.pdf scansdir"""
import glob, os, sys, time
from difflib import SequenceMatcher
sys.path.insert(0, 'ocr-lab/pa')
import pa_reader as r
truth = r.read_document(sys.argv[1])
T = ''.join(t['n'] for t in truth['tokens'])
for f in sorted(glob.glob(os.path.join(sys.argv[2], '*.pdf'))):
    t0 = time.time(); res = r.read_document(f); dt = time.time() - t0
    O = ''.join(t['n'] for t in res['tokens'])
    hit = sum(b.size for b in SequenceMatcher(None, T, O, autojunk=False).get_matching_blocks())
    print(f"{os.path.basename(f):22s} {len(res['tokens']):5d} words  recall {hit/len(T):.3f}  precision {hit/len(O):.3f}  conf {res['quality']['avg_confidence']}  {dt:.0f}s  sections {''.join(s['id'] for s in res['sections'])}", flush=True)
