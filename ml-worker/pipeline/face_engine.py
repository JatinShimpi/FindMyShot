"""
AuraFace ONNX Engine
Implements standalone face detection (SCRFD-10G) and recognition (GlintR100) using ONNX Runtime.
No dependency on non-commercial InsightFace model packs.
"""

import os
from pathlib import Path
from typing import List, Tuple, Dict, Any, Optional
import numpy as np
import cv2
import onnxruntime as ort

# Standard canonical ArcFace 112x112 5-point landmark template
ARCFACE_SRC_PTS = np.array([
    [38.2946, 51.6963],
    [73.5318, 51.5014],
    [56.0252, 71.7366],
    [41.5493, 92.3655],
    [70.7299, 92.2041]
], dtype=np.float32)


def norm_crop(img: np.ndarray, landmark: np.ndarray, image_size: int = 112) -> np.ndarray:
    """Aligns and crops a face to 112x112 using 5 facial landmarks."""
    assert landmark.shape == (5, 2)
    # Estimate similarity transform
    M, _ = cv2.estimateAffinePartial2D(landmark.astype(np.float32), ARCFACE_SRC_PTS)
    if M is None:
        # Fallback to simple crop if transform estimation fails
        x1, y1 = np.min(landmark, axis=0).astype(int)
        x2, y2 = np.max(landmark, axis=0).astype(int)
        w, h = x2 - x1, y2 - y1
        x1, y1 = max(0, x1 - int(w * 0.2)), max(0, y1 - int(h * 0.2))
        x2, y2 = min(img.shape[1], x2 + int(w * 0.2)), min(img.shape[0], y2 + int(h * 0.2))
        crop = img[y1:y2, x1:x2]
        return cv2.resize(crop, (image_size, image_size))
    
    warped = cv2.warpAffine(img, M, (image_size, image_size), borderValue=0.0)
    return warped


class FaceEngine:
    def __init__(self, models_dir: Optional[str] = None):
        if models_dir is None:
            models_dir = str(Path(__file__).parent.parent / "models")
        
        self.models_dir = Path(models_dir)
        self.detector_path = self.models_dir / "scrfd_10g_bnkps.onnx"
        self.recognizer_path = self.models_dir / "glintr100.onnx"
        
        # Configure ONNX runtime
        opts = ort.SessionOptions()
        opts.log_severity_level = 3  # hide harmless output-shape warnings on every photo
        opts.inter_op_num_threads = 2
        opts.intra_op_num_threads = 2
        opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        
        providers = ['CPUExecutionProvider']
        if 'CUDAExecutionProvider' in ort.get_available_providers():
            providers.insert(0, 'CUDAExecutionProvider')
            
        print(f"Initializing FaceEngine using providers: {providers}")
        
        self.det_session = None
        self.rec_session = None
        self._init_models(providers, opts)

    def _init_models(self, providers, opts):
        if self.detector_path.exists():
            self.det_session = ort.InferenceSession(str(self.detector_path), sess_options=opts, providers=providers)
            print("[OK] Loaded SCRFD detector")
        else:
            print(f"! Detector model missing at: {self.detector_path}")

        if self.recognizer_path.exists():
            self.rec_session = ort.InferenceSession(str(self.recognizer_path), sess_options=opts, providers=providers)
            print("[OK] Loaded GlintR100 recognizer")
        else:
            print(f"! Recognizer model missing at: {self.recognizer_path}")

    def is_ready(self) -> bool:
        return self.det_session is not None and self.rec_session is not None

    def detect_and_embed(self, img_bgr: np.ndarray, score_thresh: float = 0.5) -> List[Dict[str, Any]]:
        """
        Runs detection, alignment, and embedding extraction on an image.
        Returns a list of dicts with bbox, score, landmarks, and 512-dim embedding.
        """
        if not self.is_ready():
            raise RuntimeError("AuraFace models not loaded. Run download_models.py first.")

        # Downscale long edge to max 1024px if larger
        h, w = img_bgr.shape[:2]
        max_dim = max(h, w)
        scale = 1.0
        if max_dim > 1024:
            scale = 1024.0 / max_dim
            img_resized = cv2.resize(img_bgr, (int(w * scale), int(h * scale)))
        else:
            img_resized = img_bgr

        # Detect faces with SCRFD
        faces = self._detect_faces_scrfd(img_resized, score_thresh=score_thresh)
        
        results = []
        for face in faces:
            # Rescale bbox and landmarks back to original dimensions
            bbox = face['bbox'] / scale
            kps = face['kps'] / scale
            score = face['score']
            
            # Align and crop 112x112 face
            face_crop = norm_crop(img_bgr, kps, image_size=112)
            
            # Compute 512-dim embedding
            embedding = self._extract_embedding(face_crop)
            
            results.append({
                'bbox': bbox.tolist(),
                'score': float(score),
                'kps': kps.tolist(),
                'embedding': embedding  # 512-dim normalized float32 numpy array
            })
            
        return results

    def _detect_faces_scrfd(self, img: np.ndarray, score_thresh: float = 0.5) -> List[Dict[str, Any]]:
        """Runs SCRFD detection and outputs bounding boxes + 5 landmarks."""
        im_h, im_w = img.shape[:2]
        
        # SCRFD expects image input shape divisible by 32
        target_w = (im_w + 31) // 32 * 32
        target_h = (im_h + 31) // 32 * 32
        
        pad_img = np.zeros((target_h, target_w, 3), dtype=np.uint8)
        pad_img[:im_h, :im_w] = img
        
        # Preprocess: RGB, normalize with mean 127.5, std 128.0
        blob = cv2.dnn.blobFromImage(pad_img, 1.0 / 128.0, (target_w, target_h), (127.5, 127.5, 127.5), swapRB=True)
        
        input_name = self.det_session.get_inputs()[0].name
        outputs = self.det_session.run(None, {input_name: blob})
        
        # SCRFD output parser
        return self._postprocess_scrfd(outputs, target_w, target_h, score_thresh)

    def _postprocess_scrfd(self, outputs: List[np.ndarray], feat_w: int, feat_h: int, score_thresh: float):
        """Decodes multi-stride SCRFD outputs (scores, bboxes, kps)."""
        fmc = 3  # feature map count (strides 8, 16, 32)
        strides = [8, 16, 32]
        
        all_bboxes = []
        all_scores = []
        all_kps = []
        
        # Outputs format: [score_8, score_16, score_32, bbox_8, bbox_16, bbox_32, kps_8, kps_16, kps_32]
        for idx, stride in enumerate(strides):
            score_out = outputs[idx]
            bbox_out = outputs[idx + fmc]
            kps_out = outputs[idx + fmc * 2] if len(outputs) > fmc * 2 else None
            
            # Stride grid
            h, w = feat_h // stride, feat_w // stride
            anchor_centers = np.stack(np.mgrid[:h, :w][::-1], axis=-1).astype(np.float32) * stride
            anchor_centers = anchor_centers.reshape((-1, 2))
            
            # Repeat anchors for 2 aspect ratios
            num_anchors = 2
            anchor_centers = np.repeat(anchor_centers, num_anchors, axis=0)
            
            scores = score_out.reshape((-1, 1))
            pos_inds = np.where(scores >= score_thresh)[0]
            if len(pos_inds) == 0:
                continue
                
            scores = scores[pos_inds]
            anchor_centers = anchor_centers[pos_inds]
            
            # Distance decode: l, t, r, b
            bbox_deltas = bbox_out.reshape((-1, 4))[pos_inds] * stride
            x1 = anchor_centers[:, 0] - bbox_deltas[:, 0]
            y1 = anchor_centers[:, 1] - bbox_deltas[:, 1]
            x2 = anchor_centers[:, 0] + bbox_deltas[:, 2]
            y2 = anchor_centers[:, 1] + bbox_deltas[:, 3]
            bboxes = np.stack([x1, y1, x2, y2], axis=-1)
            
            all_bboxes.append(bboxes)
            all_scores.append(scores)
            
            if kps_out is not None:
                kps_deltas = kps_out.reshape((-1, 5, 2))[pos_inds] * stride
                kps = anchor_centers[:, None, :] + kps_deltas
                all_kps.append(kps)

        if not all_bboxes:
            return []
            
        all_bboxes = np.concatenate(all_bboxes, axis=0)
        all_scores = np.concatenate(all_scores, axis=0).flatten()
        all_kps = np.concatenate(all_kps, axis=0) if all_kps else None
        
        # NMS
        keep_inds = self._nms(all_bboxes, all_scores, iou_thresh=0.4)
        
        results = []
        for i in keep_inds:
            res = {
                'bbox': all_bboxes[i],
                'score': all_scores[i],
                'kps': all_kps[i] if all_kps is not None else None
            }
            results.append(res)
        return results

    def _nms(self, boxes: np.ndarray, scores: np.ndarray, iou_thresh: float = 0.4) -> List[int]:
        """Classic fast NMS."""
        x1 = boxes[:, 0]
        y1 = boxes[:, 1]
        x2 = boxes[:, 2]
        y2 = boxes[:, 3]
        areas = (x2 - x1 + 1) * (y2 - y1 + 1)
        order = scores.argsort()[::-1]
        
        keep = []
        while order.size > 0:
            i = order[0]
            keep.append(i)
            xx1 = np.maximum(x1[i], x1[order[1:]])
            yy1 = np.maximum(y1[i], y1[order[1:]])
            xx2 = np.minimum(x2[i], x2[order[1:]])
            yy2 = np.minimum(y2[i], y2[order[1:]])
            w = np.maximum(0.0, xx2 - xx1 + 1)
            h = np.maximum(0.0, yy2 - yy1 + 1)
            inter = w * h
            ovr = inter / (areas[i] + areas[order[1:]] - inter)
            inds = np.where(ovr <= iou_thresh)[0]
            order = order[inds + 1]
        return keep

    def _extract_embedding(self, face_112: np.ndarray) -> np.ndarray:
        """Extracts 512-dim L2-normalized embedding from 112x112 aligned face crop."""
        # GlintR100 expects (1, 3, 112, 112), normalized with mean 127.5, std 127.5
        blob = cv2.dnn.blobFromImage(face_112, 1.0 / 127.5, (112, 112), (127.5, 127.5, 127.5), swapRB=True)
        input_name = self.rec_session.get_inputs()[0].name
        net_out = self.rec_session.run(None, {input_name: blob})[0]
        
        # Flatten and L2 normalize
        feat = net_out.flatten()
        norm = np.linalg.norm(feat)
        if norm > 1e-6:
            feat = feat / norm
        return feat.astype(np.float32)
