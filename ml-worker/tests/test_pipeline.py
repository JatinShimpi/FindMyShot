import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent.parent))
from pipeline.clustering import FaceClusterer, attach_faces
from pipeline.image_utils import load_image_bgr_from_path, save_previews
from pipeline.matcher import MultiAngleMatcher

rng = np.random.default_rng(1)


def unit(v):
    return (v / np.linalg.norm(v)).astype(np.float32)


def faces_of(person, photos):
    return [{"photo_id": p, "embedding": unit(person + rng.normal(0, 0.02, 512)), "score": 0.9} for p in photos]


class PipelineTest(unittest.TestCase):
    def setUp(self):
        self.ann, self.bob = unit(rng.normal(size=512)), unit(rng.normal(size=512))
        self.profiles = FaceClusterer().cluster_faces(
            faces_of(self.ann, ["a.jpg", "both.jpg"]) + faces_of(self.bob, ["b.jpg", "both.jpg"]))

    def test_groups_each_person_separately(self):
        groups = sorted(sorted(p["matched_file_ids"]) for p in self.profiles)
        self.assertEqual(groups, [["a.jpg", "both.jpg"], ["b.jpg", "both.jpg"]])

    def test_selfie_finds_only_that_person(self):
        result = MultiAngleMatcher().match([self.ann], self.profiles)
        self.assertEqual(sorted(result["matched_file_ids"]), ["a.jpg", "both.jpg"])

    def test_weak_faces_join_only_a_clear_match(self):
        stranger = unit(rng.normal(size=512))
        weak = faces_of(self.ann, ["blurry.jpg"]) + faces_of(stranger, ["passer-by.jpg"])
        self.assertEqual(attach_faces(self.profiles, weak, 0.52), 1)
        result = MultiAngleMatcher().match([self.ann], self.profiles)
        self.assertEqual(sorted(result["matched_file_ids"]), ["a.jpg", "blurry.jpg", "both.jpg"])

    def test_stranger_matches_nothing(self):
        result = MultiAngleMatcher().match([unit(rng.normal(size=512))], self.profiles)
        self.assertEqual(result["matched_file_ids"], [])

    def test_heic_gets_browser_friendly_previews(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp) / "x.heic"
            Image.new("RGB", (2000, 1000), "red").save(src)
            save_previews(load_image_bgr_from_path(str(src)), tmp, "x.heic")
            with Image.open(Path(tmp) / "x.heic.preview.jpg") as preview:
                self.assertEqual((preview.format, preview.size), ("JPEG", (1600, 800)))
                self.assertGreater(preview.getpixel((5, 5))[0], 200)
            with Image.open(Path(tmp) / "x.heic.thumb.jpg") as thumb:
                self.assertEqual(thumb.size, (480, 240))


if __name__ == "__main__":
    unittest.main()
