"""
Agglomerative Clustering for Face Profiles
Groups face embeddings across event photos into per-person identity clusters.
"""

import base64
from typing import List, Dict, Any
import numpy as np
from scipy.spatial.distance import pdist, squareform
from scipy.cluster.hierarchy import linkage, fcluster


def float16_to_base64(vec: np.ndarray) -> str:
    """Converts a numpy vector to a base64-encoded float16 byte string (~1KB for 512 dimensions)."""
    vec_f16 = vec.astype(np.float16)
    return base64.b64encode(vec_f16.tobytes()).decode('utf-8')


def base64_to_float16(b64_str: str) -> np.ndarray:
    """Decodes a base64 string back to a float32 numpy vector."""
    raw_bytes = base64.b64decode(b64_str.encode('utf-8'))
    vec_f16 = np.frombuffer(raw_bytes, dtype=np.float16)
    return vec_f16.astype(np.float32)


class FaceClusterer:
    def __init__(self, similarity_threshold: float = 0.20, linkage_method: str = "complete"):
        # Distance threshold = 1 - similarity
        self.distance_threshold = 1.0 - similarity_threshold
        # 'average' links clusters by mean pairwise distance — a handful of
        # low-quality/ambiguous faces can "chain" two genuinely different
        # people together. 'complete' requires EVERY pairwise distance within
        # a cluster to satisfy the threshold, which is much more resistant to
        # that chaining failure mode at the cost of being stricter overall.
        self.linkage_method = linkage_method

    def cluster_faces(self, face_items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """
        Takes face_items: [
            {'photo_id': str, 'embedding': np.ndarray (512,), 'bbox': list, 'score': float},
            ...
        ]
        Returns list of profiles:
        [
            {
                'profile_id': str,
                'face_count': int,
                'matched_file_ids': List[str],
                'exemplar_vectors': List[str]  # Base64 Float16
            },
            ...
        ]
        """
        if not face_items:
            return []

        if len(face_items) == 1:
            item = face_items[0]
            emb = item['embedding']
            return [{
                'profile_id': 'prof_1',
                'face_count': 1,
                'matched_file_ids': [item['photo_id']],
                'exemplar_vectors': [float16_to_base64(emb)]
            }]

        # Stack normalized embeddings
        embeddings = np.array([f['embedding'] for f in face_items], dtype=np.float32)
        
        # Compute pairwise cosine distance
        # pdist with 'cosine' computes: 1 - (u . v) / (||u|| * ||v||)
        distances = pdist(embeddings, metric='cosine')
        
        # Guard against minor floating point precision issues < 0
        distances = np.maximum(0.0, distances)
        
        Z = linkage(distances, method=self.linkage_method)
        cluster_labels = fcluster(Z, t=self.distance_threshold, criterion='distance')
        
        # Group by cluster
        clusters = {}
        for idx, label in enumerate(cluster_labels):
            if label not in clusters:
                clusters[label] = []
            clusters[label].append(face_items[idx])

        profiles = []
        for prof_idx, (label, cluster_members) in enumerate(clusters.items(), start=1):
            unique_photos = list(set([m['photo_id'] for m in cluster_members]))
            cluster_embs = np.array([m['embedding'] for m in cluster_members], dtype=np.float32)
            
            # Select up to 3 exemplar vectors
            exemplars = self._select_exemplars(cluster_embs, max_exemplars=3)
            
            profiles.append({
                'profile_id': f"prof_{prof_idx}",
                'face_count': len(cluster_members),
                'matched_file_ids': unique_photos,
                'exemplar_vectors': [float16_to_base64(e) for e in exemplars]
            })

        # Sort profiles by photo count descending (main subjects first)
        profiles.sort(key=lambda p: len(p['matched_file_ids']), reverse=True)
        return profiles

    def _select_exemplars(self, embs: np.ndarray, max_exemplars: int = 3) -> List[np.ndarray]:
        """Selects up to max_exemplars diverse vectors representing the cluster."""
        if len(embs) <= max_exemplars:
            return [e for e in embs]

        # 1st exemplar: Vector closest to the cluster mean
        mean_vec = np.mean(embs, axis=0)
        mean_vec = mean_vec / np.linalg.norm(mean_vec)
        
        sims_to_mean = np.dot(embs, mean_vec)
        best_idx = int(np.argmax(sims_to_mean))
        
        exemplars = [embs[best_idx]]
        
        # 2nd & 3rd exemplars: Pick vectors furthest from already selected exemplars
        for _ in range(max_exemplars - 1):
            # Compute min similarity to any already chosen exemplar
            min_sims = []
            for i in range(len(embs)):
                sims = [np.dot(embs[i], ex) for ex in exemplars]
                min_sims.append(max(sims))  # worst-case similarity to current set
            
            # Pick the point with the least similarity to existing exemplars
            furthest_idx = int(np.argmin(min_sims))
            exemplars.append(embs[furthest_idx])

        return exemplars


def attach_faces(profiles: List[Dict[str, Any]], faces: List[Dict[str, Any]], min_similarity: float) -> int:
    """
    Adds photos of lower-confidence faces to the person they clearly match.
    These faces are kept out of clustering, where they can chain different
    people together, but dropping them entirely loses many good photos.
    Returns how many faces found a match.
    """
    if not profiles or not faces:
        return 0
    exemplars = np.array([base64_to_float16(v) for p in profiles for v in p['exemplar_vectors']])
    owners = [i for i, p in enumerate(profiles) for _ in p['exemplar_vectors']]
    similarities = np.array([f['embedding'] for f in faces], dtype=np.float32) @ exemplars.T

    attached = 0
    for face, row in zip(faces, similarities):
        best = int(np.argmax(row))
        if row[best] < min_similarity:
            continue
        profile = profiles[owners[best]]
        profile['face_count'] += 1
        if face['photo_id'] not in profile['matched_file_ids']:
            profile['matched_file_ids'].append(face['photo_id'])
        attached += 1
    return attached
