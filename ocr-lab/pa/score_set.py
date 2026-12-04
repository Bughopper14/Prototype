"""Reader score of test-set files against the text layer of the digital PDF of the same size: python score_set.py S scan100 tilt_p5 ..."""
import os, sys, time
from difflib import SequenceMatcher
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pa_reader as r
BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'md', 'preanalysis', 'test-set')
size = sys.argv[1]
truth = r.read_document(f'{BASE}/doc_{size}.pdf')
T = ''.join(t['n'] for t in truth['tokens'])
print(f'truth {size}: {truth["pages"]} pages {len(truth["tokens"])} words sections {"".join(s["id"] for s in truth["sections"])} charts {len(truth["images"])}', flush=True)
for v in sys.argv[2:]:
    f = f'{BASE}/{size}_{v}.pdf'
    t0 = time.time()
    try:
        res = r.read_document(f)
    except Exception as e:
        print(f'{size}_{v}: ERROR {e}', flush=True); continue
    O = ''.join(t['n'] for t in res['tokens'])
    hit = sum(b.size for b in SequenceMatcher(None, T, O, autojunk=False).get_matching_blocks())
    print(f"{size}_{v:12s} {len(res['tokens']):5d} words recall {hit/len(T):.3f} precision {hit/len(O):.3f} conf {res['quality']['avg_confidence']} sections {''.join(s['id'] for s in res['sections'])} charts {len(res['images'])} {time.time()-t0:.0f}s", flush=True)
