"""
Збирає шрифти сайту: на кожну вагу ОДИН woff2 (латиниця + кирилиця, лише потрібні символи)
замість двох файлів @fontsource (latin + cyrillic). Удвічі менше запитів і ~92 КБ замість ~177 КБ.
Шрифти Unbounded і Onest — SIL OFL 1.1, підмножини дозволені.

Запуск (потрібен Python 3 і fonttools; результат уже лежить у src/assets/fonts, перезапуск —
лише якщо змінюєте набір ваг чи символів):
    python3 -m venv .venv-fonts && .venv-fonts/bin/pip install fonttools brotli
    .venv-fonts/bin/python scripts/fonts/subset-fonts.py node_modules/@fontsource src/assets/fonts
"""
import sys, os
from fontTools.ttLib import TTFont
from fontTools.merge import Merger, Options
from fontTools import subset
src, out = sys.argv[1], sys.argv[2]
UNI = "U+0020-007E,U+00A0-00BF,U+00D7,U+00F7,U+0400-045F,U+0490-0491,U+2010-2027,U+2030-203A,U+20B4,U+2116,U+2122,U+2190-2193,U+2212"
pairs = {
  'onest-400': 'onest/files/onest-{s}-400-normal.woff2',
  'onest-500': 'onest/files/onest-{s}-500-normal.woff2',
  'onest-600': 'onest/files/onest-{s}-600-normal.woff2',
  'unbounded-600': 'unbounded/files/unbounded-{s}-600-normal.woff2',
  'unbounded-700': 'unbounded/files/unbounded-{s}-700-normal.woff2',
}
os.makedirs(out, exist_ok=True)
for name, pat in pairs.items():
    tmp = []
    for s in ('latin', 'cyrillic'):
        f = TTFont(os.path.join(src, pat.format(s=s)))
        f.flavor = None
        p = os.path.join(out, f'_{name}-{s}.ttf'); f.save(p); tmp.append(p)
    merged = Merger(options=Options(drop_tables=['vmtx','vhea','MATH'])).merge(tmp)
    mp = os.path.join(out, f'_{name}.ttf'); merged.save(mp)
    opts = subset.Options(); opts.flavor = 'woff2'; opts.layout_features = ['*']; opts.name_IDs=['*']; opts.notdef_outline=True
    f = subset.load_font(mp, opts); sub = subset.Subsetter(opts)
    sub.populate(unicodes=subset.parse_unicodes(UNI)); sub.subset(f)
    dst = os.path.join(out, f'{name}.woff2'); subset.save_font(f, dst, opts)
    for p in tmp + [mp]: os.remove(p)
    print(name, os.path.getsize(dst))
