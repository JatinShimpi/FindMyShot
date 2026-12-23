"""
Multi-Angle Selfie Matcher
Matches attendee reference selfies (Front, Left, Right) against profile exemplars.
"""

from typing import List, Dict, Any, Tuple
import numpy as np
from .clustering import base64_to_float16


class MultiAngleMatcher:
    def __init__(self, match_threshold: float = 0.52):
        self.match_threshold = match_threshold

    def match(
        self,
        selfie_embeddings: List[np.ndarray],
        profiles: List[Dict[str, Any]]
    ) -> Dict[str, Any]:
        """
        selfie_embeddings: list of 1-3 normalized 512-dim float32 embeddings
        profiles: list of profile dicts with 'profile_id', 'exemplar_vectors' (base64 f16), 'matched_file_ids'
        
        Returns:
        {
            'matched_profiles': [{'profile_id': str, 'score': float, 'photo_count': int}],
            'matched_file_ids': [str, ...],
            'total_matches': int
        }
        """
        if not selfie_embeddings or not profiles:
            return {
                'matched_profiles': [],
                'matched_file_ids': [],
                'total_matches': 0
            }

        matched_profiles = []
        all_matched_file_ids = set()

        # Stack selfie embeddings into (K, 512)
        ref_matrix = np.array(selfie_embeddings, dtype=np.float32)

        for prof in profiles:
            exemplar_b64s = prof.get('exemplar_vectors', [])
            if not exemplar_b64s:
                continue

            # Decode exemplars into (M, 512)
            exemplars = [base64_to_float16(b64) for b64 in exemplar_b64s]
            ex_matrix = np.array(exemplars, dtype=np.float32)

            # Cosine similarity matrix between (K reference poses) and (M exemplars)
            # Dot product works because both are L2 normalized
            sim_matrix = np.dot(ref_matrix, ex_matrix.T)  # Shape (K, M)

            # Max similarity across all angles and exemplars
            max_sim = float(np.max(sim_matrix))

            if max_sim >= self.match_threshold:
                matched_profiles.append({
                    'profile_id': prof['profile_id'],
                    'score': round(max_sim, 4),
                    'photo_count': len(prof.get('matched_file_ids', []))
                })
                for fid in prof.get('matched_file_ids', []):
                    all_matched_file_ids.add(fid)

        # Sort matched profiles by score descending
        matched_profiles.sort(key=lambda x: x['score'], reverse=True)

        return {
            'matched_profiles': matched_profiles,
            'matched_file_ids': list(all_matched_file_ids),
            'total_matches': len(all_matched_file_ids)
        }
