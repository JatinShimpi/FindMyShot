"""
Shared image loading helper with HEIC/HEIF support.

OpenCV's imread/imdecode can't decode HEIC (the default format on iPhone
since iOS 11) without an extra codec, and it's a near-certainty that a real
trek photo folder pulled from multiple people's phones will contain some.
This module adds a Pillow+pillow-heif fallback so those files load instead
of silently failing (folder scan) or producing a misleading "no face
detected" error (selfie upload).
"""
import io
from pathlib import Path
from typing import Optional

import numpy as np
import cv2

try:
    import pillow_heif
    pillow_heif.register_heif_opener()
    HEIF_SUPPORT = True
except ImportError:
    HEIF_SUPPORT = False

from PIL import Image, ImageOps

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"}


def _pil_to_bgr(pil_img: Image.Image) -> np.ndarray:
    """Converts a PIL image (any mode) to an OpenCV-style BGR numpy array."""
    # Phones store rotation as a tag; without this, sideways faces are missed.
    rgb = ImageOps.exif_transpose(pil_img).convert("RGB")
    arr = np.array(rgb)
    return cv2.cvtColor(arr, cv2.COLOR_RGB2BGR)


def load_image_bgr_from_path(path: str) -> Optional[np.ndarray]:
    """Loads an image file from disk as a BGR numpy array, HEIC included."""
    lower = path.lower()
    if lower.endswith(".heic") or lower.endswith(".heif"):
        if not HEIF_SUPPORT:
            print(f"! HEIC file found but pillow-heif isn't installed, skipping: {path}")
            return None
        try:
            pil_img = Image.open(path)
            return _pil_to_bgr(pil_img)
        except Exception as e:
            print(f"! Failed to decode HEIC file {path}: {e}")
            return None

    # Fast path for standard formats
    img = cv2.imread(path)
    if img is not None:
        return img

    # Fallback: some non-HEIC files (odd JPEG variants, etc.) still fail
    # under cv2 — try Pillow before giving up entirely.
    try:
        pil_img = Image.open(path)
        return _pil_to_bgr(pil_img)
    except Exception:
        return None


def load_image_bgr_from_bytes(data: bytes) -> Optional[np.ndarray]:
    """Decodes raw image bytes (e.g. an uploaded selfie) as a BGR numpy array, HEIC included."""
    nparr = np.frombuffer(data, np.uint8)
    img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    if img is not None:
        return img

    # cv2 failed — likely HEIC (or another format it can't decode). Try Pillow.
    try:
        pil_img = Image.open(io.BytesIO(data))
        return _pil_to_bgr(pil_img)
    except Exception as e:
        print(f"! Failed to decode uploaded image bytes: {e}")
        return None


def save_previews(img_bgr: np.ndarray, preview_dir: str, file_id: str) -> None:
    """
    Writes <file_id>.thumb.jpg and <file_id>.preview.jpg. Browsers can't show
    HEIC, and loading full-size originals in a photo grid is far too slow.
    """
    out = Path(preview_dir)
    out.mkdir(parents=True, exist_ok=True)
    rgb = Image.fromarray(cv2.cvtColor(img_bgr, cv2.COLOR_BGR2RGB))
    for kind, max_side, quality in (("preview", 1600, 82), ("thumb", 480, 75)):
        rgb.thumbnail((max_side, max_side))  # only ever shrinks
        rgb.save(out / f"{file_id}.{kind}.jpg", "JPEG", quality=quality)
