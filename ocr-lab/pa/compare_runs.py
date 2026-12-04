"""Accuracy of the OCR path: the word stream of a forced OCR run against the stream of the text layer of the same PDF (the text layer is the truth)."""
import json, sys, time
from difflib import SequenceMatcher
sys.path.insert(0, 'ocr-lab/pa')
import pa_reader as r

def stream(res): return list(''.join(t['n'] for t in res['tokens']))

def score(truth, got):
    sm = SequenceMatcher(None, truth, got, autojunk=False)
    hit = sum(b.size for b in sm.get_matching_blocks())
    return hit / max(1, len(truth)), hit / max(1, len(got))

if __name__ == '__main__':
    path = sys.argv[1]
    t0 = time.time(); dig = r.read_document(path); t1 = time.time()
    ocr = r.read_document(path, force_ocr=True); t2 = time.time()
    rec, prec = score(stream(dig), stream(ocr))
    print(f"digital {len(dig['tokens'])} words {t1-t0:.1f}s | ocr {len(ocr['tokens'])} words {t2-t1:.1f}s | recall {rec:.3f} precision {prec:.3f} | labels dig {len(dig['labels'])} ocr {len(ocr['labels'])} | sections dig {[s['id'] for s in dig['sections']]} ocr {[s['id'] for s in ocr['sections']]} | images {len(dig['images'])}/{len(ocr['images'])}")
    json.dump(ocr, open('ocr-lab/pa/_ocr_out.json', 'w', encoding='utf8'), ensure_ascii=False)
