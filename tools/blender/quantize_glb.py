"""Shrink a skinned .glb by storing its vertex data in bytes (KHR_mesh_quantization):
normals as signed bytes, vertex colours and skin weights as unsigned normalised bytes. Positions, joints, indices and
animations are copied as they are. Roughly halves men.glb with no visible change.

  python quantize_glb.py in.glb [out.glb]      (out defaults to in)
"""
import json
import struct
import sys

import numpy as np

CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def read(path):
    d = open(path, 'rb').read()
    assert d[:4] == b'glTF'
    n = struct.unpack('<I', d[12:16])[0]
    j = json.loads(d[20:20 + n])
    o = 20 + n
    bn = struct.unpack('<I', d[o:o + 4])[0]
    return j, d[o + 8:o + 8 + bn]


def accessor_array(j, bin_, ai):
    a = j['accessors'][ai]; v = j['bufferViews'][a['bufferView']]
    dt = CT[a['componentType']]; nc = NC[a['type']]
    off = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    stride = v.get('byteStride')
    isz = np.dtype(dt).itemsize * nc
    if stride and stride != isz:
        raw = np.frombuffer(bin_, np.uint8, a['count'] * stride, off).reshape(a['count'], stride)[:, :isz]
        arr = np.ascontiguousarray(raw).view(dt).reshape(a['count'], nc)
    else:
        arr = np.frombuffer(bin_, dt, a['count'] * nc, off).reshape(a['count'], nc)
    if a.get('normalized'):
        info = np.iinfo(dt); arr = np.maximum(arr.astype(np.float32) / info.max, -1)
    return arr


def quantize(path_in, path_out=None):
    j, bin_ = read(path_in)
    path_out = path_out or path_in
    # every accessor's data as an array; then rebuild the buffer from scratch
    arrays = {}
    kinds = {}
    for m in j['meshes']:
        for p in m['primitives']:
            for k, ai in p['attributes'].items():
                kinds[ai] = k
    for ai, a in enumerate(j['accessors']):
        arr = accessor_array(j, bin_, ai)
        k = kinds.get(ai)
        new = None
        if k == 'NORMAL':
            q = np.clip(np.round(arr * 127), -127, 127).astype(np.int8)
            new = np.concatenate([q, np.zeros((len(q), 1), np.int8)], 1)   # pad each to 4 bytes
            a.update(componentType=5120, normalized=True)
        elif k == 'COLOR_0':
            if arr.shape[1] == 3:
                arr = np.concatenate([arr, np.ones((len(arr), 1), np.float32)], 1); a['type'] = 'VEC4'
            new = np.clip(np.round(arr * 255), 0, 255).astype(np.uint8)
            a.update(componentType=5121, normalized=True)
        elif k and k.startswith('WEIGHTS_'):
            w = arr.astype(np.float64); s = w.sum(1, keepdims=True); s[s == 0] = 1; w = w / s
            q = np.floor(w * 255).astype(np.int32)
            # hand the rounding remainder to the largest weight, so each vertex's weights still add to exactly 255
            rem = 255 - q.sum(1); q[np.arange(len(q)), w.argmax(1)] += rem
            new = q.astype(np.uint8)
            a.update(componentType=5121, normalized=True)
        if new is not None:
            a.pop('min', None); a.pop('max', None)
            arrays[ai] = (new, k == 'NORMAL')
        else:
            arrays[ai] = (np.ascontiguousarray(arr if not a.get('normalized') else accessor_raw(j, bin_, ai)), False)
    # one buffer view per accessor, 4-byte aligned; vertex attributes get a stride (normals are 3 bytes padded to 4)
    out = bytearray(); views = []
    for ai, a in enumerate(j['accessors']):
        arr, padded = arrays[ai]
        while len(out) % 4:
            out.append(0)
        b = arr.tobytes()
        view = {'buffer': 0, 'byteOffset': len(out), 'byteLength': len(b)}
        old = j['bufferViews'][a['bufferView']]
        if 'target' in old:
            view['target'] = old['target']
        if padded:
            view['byteStride'] = 4
        elif old.get('target') == 34962 and arr.dtype.itemsize * arr.shape[1] % 4:
            # an attribute whose element is not a multiple of 4 bytes needs padding too
            raise SystemExit('unaligned attribute ' + kinds.get(ai, '?'))
        out += b
        a['bufferView'] = len(views); a.pop('byteOffset', None)
        views.append(view)
    # images or anything else stored in buffer views (none in men.glb) would be lost: refuse rather than drop them
    if any('bufferView' in im for im in j.get('images', [])):
        raise SystemExit('images in buffer views are not handled')
    j['bufferViews'] = views
    j['buffers'] = [{'byteLength': len(out)}]
    for key in ('extensionsUsed', 'extensionsRequired'):
        lst = j.setdefault(key, [])
        if 'KHR_mesh_quantization' not in lst:
            lst.append('KHR_mesh_quantization')
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    while len(out) % 4:
        out.append(0)
    total = 12 + 8 + len(js) + 8 + len(out)
    with open(path_out, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, total))
        f.write(struct.pack('<I4s', len(js), b'JSON')); f.write(js)
        f.write(struct.pack('<I4s', len(out), b'BIN\0')); f.write(bytes(out))
    return total


def accessor_raw(j, bin_, ai):
    """An already normalised integer accessor, kept in its own type."""
    a = j['accessors'][ai]; v = j['bufferViews'][a['bufferView']]
    dt = CT[a['componentType']]; nc = NC[a['type']]
    off = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    return np.frombuffer(bin_, dt, a['count'] * nc, off).reshape(a['count'], nc).copy()


if __name__ == '__main__':
    src = sys.argv[1]; dst = sys.argv[2] if len(sys.argv) > 2 else src
    n = quantize(src, dst)
    print('wrote', dst, n // 1024, 'KB')
