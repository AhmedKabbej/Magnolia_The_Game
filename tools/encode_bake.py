# Encode une texture cuite Cycles (EXR linéaire) en JPG log2 (HDR 16 diaphs dans 8 bits).
# décodage côté shader : L = exp2(E * 16.0 - 12.0)
import os, sys
os.environ['OPENCV_IO_ENABLE_OPENEXR'] = '1'
import cv2, numpy as np
src, dst = sys.argv[1], sys.argv[2]
size = int(sys.argv[3]) if len(sys.argv) > 3 else 0
denoise = float(sys.argv[4]) if len(sys.argv) > 4 else 0
import OpenEXR
with OpenEXR.File(src) as f:
    ch = f.channels()
    keys = list(ch.keys())
    if 'RGBA' in ch or 'RGB' in ch:
        arr = ch['RGBA' if 'RGBA' in ch else 'RGB'].pixels[..., :3]
    else:
        def g(n):
            k = [x for x in keys if x.split('.')[-1] == n][0]; return ch[k].pixels
        arr = np.stack([g('R'), g('G'), g('B')], -1)
img = arr[..., ::-1].astype(np.float32)   # -> BGR
if size and img.shape[0] != size and img.shape[0] == img.shape[1]:
    img = cv2.resize(img, (size, size), interpolation=cv2.INTER_AREA)
L = np.clip(img, 2**-12, 2**4)
E = (np.log2(L) + 12.0) / 16.0
E8 = np.clip(E * 255.0 + 0.5, 0, 255).astype(np.uint8)
if denoise > 0:
    E8 = cv2.fastNlMeansDenoisingColored(E8, None, denoise, denoise, 5, 15)
cv2.imwrite(dst, E8, [cv2.IMWRITE_JPEG_QUALITY, int(os.environ.get("Q", "92")), cv2.IMWRITE_JPEG_SAMPLING_FACTOR, cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444])
print(dst, os.path.getsize(dst), 'mean', float(img.mean()), 'max', float(img.max()))
