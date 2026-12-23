"""
Local FastAPI ML Server for FindMyShot
Exposes face detection, clustering, and multi-angle matching endpoints to the FindMyShot API on the same laptop.
"""

import os
import sys
import io
import json
import pickle
import threading
import traceback
from pathlib import Path
from typing import List, Optional, Dict, Any
import cv2
import numpy as np
from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from pydantic import BaseModel

# Add parent directory to sys.path
sys.path.insert(0, str(Path(__file__).parent))

from pipeline.face_engine import FaceEngine
from pipeline.clustering import FaceClusterer, attach_faces
from pipeline.matcher import MultiAngleMatcher
from pipeline.image_utils import (
    load_image_bgr_from_path,
    load_image_bgr_from_bytes,
    save_previews,
    IMAGE_EXTENSIONS,
    HEIF_SUPPORT,
)

app = FastAPI(title="FindMyShot Local ML Worker", version="1.0.0")

# Only the API on this same laptop talks to this worker. No CORS headers, and
# the Host check blocks DNS-rebinding, so web pages can't make it read folders.
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])

# Initialize engines
engine = FaceEngine()
# These three defaults were tuned together on a real 785-photo trek album.
# If you change one, re-check the others (see POST /recluster).
cluster_threshold = float(os.getenv("FMS_CLUSTER_THRESHOLD", "0.20"))
cluster_linkage = os.getenv("FMS_CLUSTER_LINKAGE", "complete")
min_face_score = float(os.getenv("FMS_MIN_FACE_SCORE", "0.85"))
match_threshold = float(os.getenv("FMS_MATCH_THRESHOLD", "0.52"))

# Developer option: keep raw face embeddings on disk so /recluster works.
# Off by default, so that deleting an album really deletes its face data.
KEEP_FACE_CACHE = os.getenv("FMS_KEEP_FACE_CACHE", "0") == "1"

clusterer = FaceClusterer(similarity_threshold=cluster_threshold, linkage_method=cluster_linkage)
matcher = MultiAngleMatcher(match_threshold=match_threshold)


class IndexFolderRequest(BaseModel):
    folder_path: str
    event_id: str
    preview_dir: str


@app.get("/health")
def health_check():
    return {
        "status": "healthy",
        "models_ready": engine.is_ready(),
        "cluster_threshold": cluster_threshold,
        "cluster_linkage": cluster_linkage,
        "min_face_score": min_face_score,
        "match_threshold": match_threshold,
        "heic_support": HEIF_SUPPORT
    }


# In-memory job store. Fine for local dev (single process, no restarts mid-job);
# a real deployment (Modal) would use a proper job/queue mechanism instead.
indexing_jobs: Dict[str, Dict[str, Any]] = {}

# Raw per-face embeddings get cached to disk after detection, separately from
# the clustered result. Clustering threshold can't be picked analytically —
# it has to be tuned against real photos — so re-clustering needs to be cheap
# (seconds) and NOT require re-running the ~hour-long detect+embed pass again.
CACHE_DIR = Path(__file__).parent / "cache"


def _cache_path(event_id: str) -> Path:
    return CACHE_DIR / f"{event_id}_faces.pkl"


def _save_face_cache(event_id: str, all_faces: list, photos_metadata: list, skipped_files: list):
    CACHE_DIR.mkdir(exist_ok=True)
    with open(_cache_path(event_id), "wb") as f:
        pickle.dump({
            "all_faces": all_faces,
            "photos_metadata": photos_metadata,
            "skipped_files": skipped_files
        }, f)


def _load_face_cache(event_id: str) -> Optional[dict]:
    path = _cache_path(event_id)
    if not path.exists():
        return None
    with open(path, "rb") as f:
        return pickle.load(f)


def _run_indexing_job(event_id: str, folder_path: str, preview_dir: str):
    """Runs the actual (slow) indexing work on a background thread."""
    try:
        folder = Path(folder_path)
        image_paths = sorted(p for p in folder.iterdir() if p.suffix.lower() in IMAGE_EXTENSIONS)
        if not image_paths:
            raise ValueError("No photos found directly inside this folder.")

        all_faces = []
        photos_metadata = []
        skipped_files = []
        total = len(image_paths)

        for i, img_path in enumerate(image_paths):
            file_id = img_path.name
            # One bad photo must not lose an hour of work on the others.
            try:
                img = load_image_bgr_from_path(str(img_path))
                if img is None:
                    raise ValueError("could not decode image")
                save_previews(img, preview_dir, file_id)
                detected = engine.detect_and_embed(img, score_thresh=0.5)
            except Exception as e:
                print(f"! Skipped {file_id}: {e}")
                skipped_files.append(file_id)
                detected = None

            if detected is not None:
                h, w = img.shape[:2]
                photos_metadata.append({
                    "file_id": file_id,
                    "filename": img_path.name,
                    "width": w,
                    "height": h
                })
                for face in detected:
                    all_faces.append({
                        "photo_id": file_id,
                        "embedding": face["embedding"],
                        "bbox": face["bbox"],
                        "score": face["score"]
                    })

            indexing_jobs[event_id]["progress"] = {"processed": i + 1, "total": total}
            if (i + 1) % 10 == 0 or (i + 1) == total:
                print(f"[Indexing {event_id}] {i + 1}/{total} photos processed")

        if not photos_metadata:
            raise ValueError("None of the photos in this folder could be read.")

        if KEEP_FACE_CACHE:
            _save_face_cache(event_id, all_faces, photos_metadata, skipped_files)

        # Group only confident faces: weaker ones chain different people together.
        # Then add the weaker ones back wherever they clearly match someone.
        good_faces = [f for f in all_faces if f["score"] >= min_face_score]
        weak_faces = [f for f in all_faces if f["score"] < min_face_score]
        profiles = clusterer.cluster_faces(good_faces)
        attached = attach_faces(profiles, weak_faces, match_threshold)

        indexing_jobs[event_id] = {
            "status": "done",
            "progress": {"processed": total, "total": total},
            "result": {
                "event_id": event_id,
                "photo_count": len(photos_metadata),
                "face_count": len(good_faces) + attached,
                "profiles": profiles,
                "photos": photos_metadata,
                "skipped_files": skipped_files
            }
        }
    except Exception as e:
        traceback.print_exc()
        indexing_jobs[event_id] = {"status": "error", "error": str(e)}


class ReclusterRequest(BaseModel):
    similarity_threshold: float
    linkage_method: str = "complete"
    min_detection_score: float = 0.85


@app.post("/recluster/{event_id}")
async def recluster(event_id: str, req: ReclusterRequest):
    """
    Re-runs ONLY clustering against already-computed face embeddings for a
    previously indexed event, at a new similarity threshold — seconds instead
    of re-running the full detect+embed pass. Does not touch the database;
    just returns the new profile breakdown so you can judge quality before
    deciding to actually apply it.
    """
    cached = _load_face_cache(event_id)
    if cached is None:
        raise HTTPException(status_code=404, detail=f"No cached face data for event_id: {event_id}")

    faces = cached["all_faces"]
    if req.min_detection_score > 0:
        faces = [f for f in faces if f["score"] >= req.min_detection_score]

    trial_clusterer = FaceClusterer(
        similarity_threshold=req.similarity_threshold,
        linkage_method=req.linkage_method
    )
    profiles = trial_clusterer.cluster_faces(faces)

    singleton_count = sum(1 for p in profiles if len(p["matched_file_ids"]) == 1)

    return {
        "event_id": event_id,
        "similarity_threshold": req.similarity_threshold,
        "photo_count": len(cached["photos_metadata"]),
        "face_count": len(faces),
        "profile_count": len(profiles),
        "singleton_profile_count": singleton_count,
        "profiles": profiles,
        "photos": cached["photos_metadata"],
        "skipped_files": cached["skipped_files"]
    }


@app.post("/index-local-folder")
async def index_local_folder(req: IndexFolderRequest):
    """
    Kicks off indexing of a local directory of photos as a background job and
    returns immediately — real folders (hundreds of large photos, processed
    sequentially) take minutes, far longer than most HTTP client default
    timeouts tolerate for a single blocking request. Poll /index-status/{event_id}
    for progress and the final result.
    """
    if not engine.is_ready():
        raise HTTPException(status_code=503, detail="AuraFace models not loaded. Run download_models.py.")

    folder = Path(req.folder_path)
    if not folder.exists() or not folder.is_dir():
        raise HTTPException(status_code=400, detail=f"Directory does not exist: {req.folder_path}")

    indexing_jobs[req.event_id] = {"status": "processing", "progress": {"processed": 0, "total": 0}}
    thread = threading.Thread(
        target=_run_indexing_job,
        args=(req.event_id, req.folder_path, req.preview_dir),
        daemon=True
    )
    thread.start()

    return {"event_id": req.event_id, "status": "processing"}


@app.get("/index-status/{event_id}")
async def index_status(event_id: str):
    job = indexing_jobs.get(event_id)
    if job is None:
        raise HTTPException(status_code=404, detail=f"No indexing job found for event_id: {event_id}")
    if job["status"] in ("done", "error"):
        # Delivered once, then dropped so face data doesn't linger in memory.
        indexing_jobs.pop(event_id, None)
    return job


@app.post("/match-selfies")
async def match_selfies(
    selfies: List[UploadFile] = File(...),
    profiles_json: str = Form(...)
):
    """
    Accepts 1 to 3 selfie images + the event's profile list.
    Extracts face embeddings from each selfie and runs multi-angle max similarity matching.
    """
    if not engine.is_ready():
        raise HTTPException(status_code=503, detail="AuraFace models not loaded.")

    try:
        profiles = json.loads(profiles_json)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid profiles_json: {str(e)}")

    selfie_embeddings = []

    for selfie_file in selfies:
        contents = await selfie_file.read()
        img = load_image_bgr_from_bytes(contents)
        if img is None:
            continue

        detected = engine.detect_and_embed(img, score_thresh=0.5)
        if detected:
            # Pick the largest/most prominent face in the selfie
            best_face = max(detected, key=lambda f: (f['bbox'][2] - f['bbox'][0]) * (f['bbox'][3] - f['bbox'][1]))
            selfie_embeddings.append(best_face["embedding"])

    if not selfie_embeddings:
        return {
            "error": "No face detected in any of the uploaded selfies. Please retake in good lighting.",
            "matched_profiles": [],
            "matched_file_ids": [],
            "total_matches": 0
        }

    # Match across all profiles
    result = matcher.match(selfie_embeddings, profiles)
    result["reference_faces_detected"] = len(selfie_embeddings)
    return result


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, access_log=False, log_level="warning", host="127.0.0.1", port=int(os.getenv("FMS_ML_PORT", "8001")))
