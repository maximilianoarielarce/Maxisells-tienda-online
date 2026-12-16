#!/usr/bin/env python3
"""Edita una foto del proveedor: borra su nombre y sube el porcentaje a los montos con "$".

Uso: python3 sync/editar_foto.py <entrada> <salida.webp> <recargo_porcentaje>
Imprime un JSON con el resultado:
  {"status": "sin_cambios" | "editada" | "fallo", "nombre": bool, "precios": [[viejo, nuevo], ...], "motivo": "..."}
"""
import json, math, os, re, subprocess, sys
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
FONT = os.path.join(HERE, 'fonts', 'oswald-600.ttf')
# Nombre del proveedor tal como aparece en sus placas (para reconocerlo aunque la lectura de texto falle)
MARCA = cv2.imread(os.path.join(HERE, 'fonts', 'marca-proveedor.png'), cv2.IMREAD_GRAYSCALE)
NAME = re.compile(r'sc[o0]tt', re.I)
NAME_2ND = re.compile(r'ectr|ctr[o0]n|[o0]n[i1l]cs|onics|tr[o0]n', re.I)
PRICE = re.compile(r'^[$S]\s?(\d{1,3}(?:[.,]\d{3})+|\d{3,9})([.,]\d{2})?[.,;:]?$')
PASSES = [(1, '3', False), (1, '11', False), (1, '11', True), (2, '11', False), (0.5, '3', False)]


def ocr_words(img):
    """Palabras con su caja, leyendo la foto en varias escalas y modos (el texto grande y el chico se leen distinto)."""
    g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    words = []
    for scale, psm, invert in PASSES:
        v = g if scale == 1 else cv2.resize(g, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC if scale > 1 else cv2.INTER_AREA)
        if invert:
            v = 255 - v
        ok, png = cv2.imencode('.png', v)
        out = subprocess.run(['tesseract', 'stdin', 'stdout', '--psm', psm, 'tsv'], input=png.tobytes(),
                             capture_output=True, timeout=120).stdout.decode('utf-8', 'replace')
        for line in out.splitlines()[1:]:
            p = line.split('\t')
            if len(p) < 12 or not p[11].strip():
                continue
            x, y, w, h = (int(round(int(v) / scale)) for v in p[6:10])
            words.append({'t': p[11].strip(), 'x': x, 'y': y, 'w': max(w, 1), 'h': max(h, 1)})
    # sacar duplicados (la misma palabra leída en varias pasadas); se prefiere la que parece precio
    words.sort(key=lambda w: 0 if PRICE.match(w['t']) else 1)
    uniq = []
    for w in words:
        if not any(iou(w, u) > 0.3 for u in uniq):
            uniq.append(w)
    return uniq


def iou(a, b):
    x0, y0 = max(a['x'], b['x']), max(a['y'], b['y'])
    x1, y1 = min(a['x'] + a['w'], b['x'] + b['w']), min(a['y'] + a['h'], b['y'] + b['h'])
    inter = max(0, x1 - x0) * max(0, y1 - y0)
    return inter / float(a['w'] * a['h'] + b['w'] * b['h'] - inter)


def find_marca(img, threshold=0.6):
    """Busca el nombre del proveedor con su forma (texto claro u oscuro, cualquier tamaño). Devuelve la máscara."""
    g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32)
    tpl = MARCA.astype(np.float32)
    best = (0, None)
    for width in np.geomspace(120, 900, 28):
        s = width / tpl.shape[1]
        t = cv2.resize(tpl, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
        if t.shape[0] < 8 or t.shape[1] >= g.shape[1] or t.shape[0] >= g.shape[0]:
            continue
        for src in (g, 255 - g):
            r = cv2.matchTemplate(src, t, cv2.TM_CCOEFF_NORMED)
            _, mx, _, loc = cv2.minMaxLoc(r)
            if mx > best[0]:
                best = (mx, (loc, t))
    if best[0] < threshold:
        return None
    (x, y), t = best[1]
    mask = np.zeros(g.shape, np.uint8)
    mask[y:y + t.shape[0], x:x + t.shape[1]] = (t > 60).astype(np.uint8) * 255
    return cv2.dilate(mask, np.ones((5, 5), np.uint8))


def merge_dollar(words):
    """Une "$" suelto con el número que le sigue."""
    out, used = [], set()
    for i, w in enumerate(words):
        if i in used:
            continue
        if w['t'] == '$':
            for j, n in enumerate(words):
                if j != i and j not in used and re.match(r'^\d', n['t']) and abs(n['y'] - w['y']) < w['h'] and 0 <= n['x'] - (w['x'] + w['w']) < w['h']:
                    x0, y0 = min(w['x'], n['x']), min(w['y'], n['y'])
                    x1, y1 = max(w['x'] + w['w'], n['x'] + n['w']), max(w['y'] + w['h'], n['y'] + n['h'])
                    out.append({'t': '$' + n['t'], 'x': x0, 'y': y0, 'w': x1 - x0, 'h': y1 - y0})
                    used.update({i, j})
                    break
            else:
                out.append(w)
        else:
            out.append(w)
    return out


def ink_mask(img, w, pad=3):
    """Píxeles de las letras dentro de la caja de una palabra.
    Separa los colores de la caja en dos grupos: el más grande es el fondo y el otro las letras."""
    H, W = img.shape[:2]
    x0, y0 = max(0, w['x']), max(0, w['y'])
    x1, y1 = min(W, w['x'] + w['w']), min(H, w['y'] + w['h'])
    roi = img[y0:y1, x0:x1].reshape(-1, 3).astype(np.float32)
    full = np.zeros((H, W), np.uint8)
    if len(roi) < 20:
        return full, None
    _, labels, centers = cv2.kmeans(roi, 2, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 20, 1.0), 3, cv2.KMEANS_PP_CENTERS)
    labels = labels.ravel()
    ink = 0 if (labels == 0).sum() < (labels == 1).sum() else 1
    if np.linalg.norm(centers[0] - centers[1]) < 50:  # sin contraste suficiente
        return full, None
    m = (labels == ink).reshape(y1 - y0, x1 - x0).astype(np.uint8) * 255
    full[y0:y1, x0:x1] = m
    # se extiende un poco por si la caja de la palabra cortó el borde de alguna letra
    grow = np.zeros_like(full)
    gx0, gy0, gx1, gy1 = max(0, x0 - pad), max(0, y0 - pad), min(W, x1 + pad), min(H, y1 + pad)
    region = img[gy0:gy1, gx0:gx1].astype(np.float32)
    near = (np.linalg.norm(region - centers[ink], axis=2) < np.linalg.norm(region - centers[1 - ink], axis=2))
    grow[gy0:gy1, gx0:gx1] = near.astype(np.uint8) * 255
    full = cv2.bitwise_and(grow, cv2.dilate(full, np.ones((2 * pad + 1, 2 * pad + 1), np.uint8)))
    full = keep_letters(full)
    color = centers[ink]
    return full, color


def keep_letters(mask):
    """Se queda con las manchas que forman una línea de letras parejas (saca bordes, fondo y renglones vecinos)."""
    n, lab, st, cen = cv2.connectedComponentsWithStats(mask)
    comps = [i for i in range(1, n) if st[i, cv2.CC_STAT_AREA] > 4]
    if not comps:
        return mask
    hs = np.array([st[i, cv2.CC_STAT_HEIGHT] for i in comps])
    tall = [i for i in comps if st[i, cv2.CC_STAT_HEIGHT] >= 0.5 * hs.max()]
    hmed = np.median([st[i, cv2.CC_STAT_HEIGHT] for i in tall])
    ymed = np.median([st[i, cv2.CC_STAT_TOP] + st[i, cv2.CC_STAT_HEIGHT] / 2 for i in tall])
    out = np.zeros_like(mask)
    for i in comps:
        h, w = st[i, cv2.CC_STAT_HEIGHT], st[i, cv2.CC_STAT_WIDTH]
        cy = st[i, cv2.CC_STAT_TOP] + h / 2
        letter = h <= 1.6 * hmed and w <= 2.5 * hmed and abs(cy - ymed) <= 0.6 * hmed
        if letter:
            out[lab == i] = 255
    return out


def fmt(value, decimals):
    s = f'{value:,}'.replace(',', '.')
    return f'${s}{decimals or ""}'


def render(text, target_w, target_h):
    f = ImageFont.truetype(FONT, 240)
    bb = f.getbbox(text)
    im = Image.new('L', (bb[2] - bb[0] + 20, bb[3] - bb[1] + 20), 0)
    ImageDraw.Draw(im).text((10 - bb[0], 10 - bb[1]), text, font=f, fill=255)
    a = np.array(im)
    ys, xs = np.where(a > 0)
    a = a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    return cv2.resize(a, (max(1, int(round(target_w))), max(1, int(round(target_h)))), interpolation=cv2.INTER_AREA)


def paste(img, alpha, x, y, bgr):
    H, W = img.shape[:2]
    h, w = alpha.shape
    x, y = max(0, min(x, W - w)), max(0, min(y, H - h))
    roi = img[y:y + h, x:x + w].astype(float)
    al = alpha[..., None] / 255.0
    img[y:y + h, x:x + w] = (roi * (1 - al) + np.array(bgr, float) * al).astype(np.uint8)


def digits(s):
    return re.sub(r'\D', '', s)


def read_crop(img, x0, y0, x1, y1, pad=8):
    """Lee un recorte de una sola línea en varias escalas; devuelve los números leídos (solo dígitos)."""
    H, W = img.shape[:2]
    crop = cv2.cvtColor(img[max(0, y0 - pad):min(H, y1 + pad), max(0, x0 - pad):min(W, x1 + pad)], cv2.COLOR_BGR2GRAY)
    reads = []
    for scale in (1, 2):
        v = crop if scale == 1 else cv2.resize(crop, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
        for inv in (False, True):
            ok, png = cv2.imencode('.png', 255 - v if inv else v)
            t = subprocess.run(['tesseract', 'stdin', 'stdout', '--psm', '7'], input=png.tobytes(),
                               capture_output=True, timeout=60).stdout.decode('utf-8', 'replace')
            reads.append(digits(t))
    return reads


def main(src, dst, markup):
    img = cv2.imread(src, cv2.IMREAD_COLOR)
    if img is None:
        return {'status': 'fallo', 'motivo': 'no se pudo abrir la imagen'}
    words = merge_dollar(ocr_words(img))

    name_words = [w for w in words if NAME.search(w['t'])]
    if name_words:  # "ELECTRONICS" solo se borra si está en la misma línea que el nombre
        for w in words:
            if w not in name_words and NAME_2ND.search(w['t']) and any(abs(w['y'] - n['y']) < n['h'] for n in name_words):
                name_words.append(w)

    prices = []
    for w in words:
        if any(iou(w, q[0]) > 0.2 for q in prices):
            continue
        m = PRICE.match(w['t'])
        if m:
            value = int(re.sub(r'[.,]', '', m.group(1)))
            dec = (',' + m.group(2)[1:]) if m.group(2) else None
            if value >= 100:
                prices.append((w, value, dec))

    marca = find_marca(img)
    if not name_words and not prices and marca is None:
        return {'status': 'sin_cambios', 'nombre': False, 'precios': []}

    out = img.copy()
    # 1) borrar el nombre
    mask = np.zeros(img.shape[:2], np.uint8)
    if marca is not None:
        mask |= marca
    for w in name_words:
        m, _ = ink_mask(img, w)
        mask |= m
    # 2) borrar los precios viejos (guardando dónde y cómo estaban)
    plans = []
    for w, value, dec in prices:
        m, color = ink_mask(img, w)
        ys, xs = np.where(m > 0)
        if color is None or len(xs) == 0:
            return {'status': 'fallo', 'motivo': f'no se pudo ubicar el precio {w["t"]}'}
        # confirmar el monto leyendo de nuevo solo ese recorte: al menos 2 lecturas tienen que coincidir
        reads = [r for r in read_crop(img, xs.min(), ys.min(), xs.max(), ys.max()) if len(r) >= 3]
        best = max(set(reads), key=reads.count) if reads else None
        if not best or reads.count(best) < 2:
            return {'status': 'fallo', 'motivo': f'no se pudo leer con seguridad el precio {w["t"]}'}
        if best != digits(w['t']):  # la primera lectura se equivocó: vale lo que coincide en el recorte
            value, dec = int(best), None
        mask |= m
        new_value = math.ceil(round(value * (1 + markup / 100), 2))
        old_s, new_s = fmt(value, dec), fmt(new_value, dec)
        alone = not any(o is not w and abs((o['y'] + o['h'] / 2) - (w['y'] + w['h'] / 2)) < w['h'] / 2 for o in words)
        plans.append({'x0': xs.min(), 'x1': xs.max(), 'y0': ys.min(), 'y1': ys.max(), 'color': color,
                      'old': old_s, 'new': new_s, 'centrado': alone})
    mask = cv2.dilate(mask, np.ones((5, 5), np.uint8))
    out = cv2.inpaint(out, mask, 6, cv2.INPAINT_TELEA)
    # 3) escribir los precios nuevos
    for p in plans:
        ink_w, ink_h = p['x1'] - p['x0'] + 1, p['y1'] - p['y0'] + 1
        a = render(p['new'], ink_w * len(p['new']) / len(p['old']), ink_h)
        x = (p['x0'] + p['x1']) // 2 - a.shape[1] // 2 if p['centrado'] else p['x0']
        paste(out, a, x, p['y0'], p['color'])
        p['nx0'], p['nx1'] = x, x + a.shape[1]

    if os.environ.get('EDITAR_DEBUG'):
        cv2.imwrite(dst + '.debug.png', out)
    # 4) verificar releyendo la foto editada
    check = merge_dollar(ocr_words(out))
    texts = [w['t'] for w in check]
    if any(NAME.search(t) for t in texts) or find_marca(out) is not None:
        return {'status': 'fallo', 'motivo': 'el nombre sigue apareciendo después de editar'}
    found = {digits(t) for t in texts}
    news = {digits(q['new']) for q in plans}
    for p in plans:
        reads = read_crop(out, min(p['x0'], p['nx0']), p['y0'], max(p['x1'], p['nx1']), p['y1'])
        if digits(p['new']) not in reads:
            return {'status': 'fallo', 'motivo': f'no se pudo confirmar el precio nuevo {p["new"]}'}
        if digits(p['old']) not in news and (digits(p['old']) in reads or digits(p['old']) in found):
            return {'status': 'fallo', 'motivo': f'el precio viejo {p["old"]} sigue apareciendo'}

    cv2.imwrite(dst, out, [cv2.IMWRITE_WEBP_QUALITY, 90])
    return {'status': 'editada', 'nombre': bool(name_words) or marca is not None, 'precios': [[p['old'], p['new']] for p in plans]}


if __name__ == '__main__':
    try:
        print(json.dumps(main(sys.argv[1], sys.argv[2], float(sys.argv[3])), ensure_ascii=False))
    except Exception as e:  # nunca romper la sincronización por una foto
        print(json.dumps({'status': 'fallo', 'motivo': str(e)[:200]}, ensure_ascii=False))
