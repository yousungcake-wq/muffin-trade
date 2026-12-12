"""V.bin (score.c 출력, double 4096×64) → src/casino/yacht-v.dat (×100 정수, 차분 zigzag varint, 도달 가능한 상태만)"""
import array, sys
V = array.array('d'); V.frombytes(open(sys.argv[1] if len(sys.argv) > 1 else 'V.bin', 'rb').read())
reach = []
for u in range(64):
    r = {0}
    for f in range(6):
        if u >> f & 1:
            r = {min(63, s + x * (f + 1)) for s in r for x in range(6)}
    reach.append(r)
out = bytearray(); prev = 0
for mask in range(4095):
    for up in range(64):
        if up not in reach[mask & 63]:
            continue
        q = round(V[(mask << 6) | up] * 100); d = q - prev; prev = q
        z = d * 2 if d >= 0 else -d * 2 - 1
        while True:
            b = z & 0x7f; z >>= 7
            if z: out.append(b | 0x80)
            else: out.append(b); break
open(sys.argv[2] if len(sys.argv) > 2 else 'yacht-v.dat', 'wb').write(bytes(out))
