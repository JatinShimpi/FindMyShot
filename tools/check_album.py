"""
Quick end-to-end test script for the local FindMyShot pipeline.

Usage:
  1. Put some photos in a folder, for example test_photos/.
  2. Start FindMyShot in another terminal: npm start
  3. Run this script:
       python tools/check_album.py --folder test_photos
       python tools/check_album.py --folder test_photos --selfie path/to/a_selfie.jpg

  Testing-only shortcut: instead of a real selfie, reuse one of the photos
  already sitting in your sample folder as the reference face:
       python tools/check_album.py --folder test_photos --list-samples
       python tools/check_album.py --folder test_photos --sample IMG_0234.jpg

  Caveat: if the sample photo has multiple people in it, the matcher picks
  the single LARGEST detected face as the reference — it won't ask you which
  person you meant. For a clean test, pick a sample where your target person
  is the most prominent face in frame, or crop the photo down to just them.
"""
import argparse
import json
import os
import time
import sys
import requests

API_BASE = "http://127.0.0.1:3000"


def create_event(folder_path: str, name: str = "Local Test Event"):
    resp = requests.post(f"{API_BASE}/api/events", json={
        "name": name,
        "folderPath": os.path.abspath(folder_path),
    })
    resp.raise_for_status()
    return resp.json()


def wait_for_ready(slug: str, timeout_s: int = 6 * 3600):
    print(f"Waiting for indexing to finish (slug={slug})...")
    start = time.time()
    while time.time() - start < timeout_s:
        resp = requests.get(f"{API_BASE}/api/events/{slug}")
        resp.raise_for_status()
        data = resp.json()
        status = data["status"]
        print(f"  status={status} photos={data.get('photoCount')} profiles={data.get('profileCount')}")
        if status in ("ready", "failed"):
            return data
        time.sleep(3)
    raise TimeoutError("Indexing did not finish in time")


def print_profile_summary(slug: str):
    # There's no direct "list profiles" endpoint exposed yet, so we infer from
    # the browse-all-photos + event metadata. For a real cluster-quality check,
    # eyeball the photos returned per profile via the /match endpoint below,
    # or inspect data/findmyshot.db directly (see note at bottom of script output).
    pass


def test_match(slug: str, selfie_paths):
    files = [("selfies", (p.split("/")[-1].split("\\")[-1], open(p, "rb"), "image/jpeg")) for p in selfie_paths]
    resp = requests.post(f"{API_BASE}/api/events/{slug}/match", files=files)
    for _, (fname, f, _) in zip(files, files):
        f.close()
    resp.raise_for_status()
    return resp.json()


IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"}


def list_samples(folder_path: str):
    names = sorted(
        f for f in os.listdir(folder_path)
        if os.path.splitext(f)[1].lower() in IMAGE_EXTS
    )
    if not names:
        print(f"No image files found in {folder_path}")
        return
    print(f"Sample photos available in {folder_path}:")
    for n in names:
        print(f"  {n}")
    print("\nUse one with: --sample <filename>")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--folder", required=True, help="Path to a folder of real trek photos")
    parser.add_argument("--selfie", action="append", default=[], help="Path to a reference selfie (repeatable, up to 3)")
    parser.add_argument("--sample", action="append", default=[],
                         help="Filename (not full path) of a photo already in --folder to reuse "
                              "as the reference face, instead of a real selfie. Testing only — "
                              "repeatable, up to 3.")
    parser.add_argument("--list-samples", action="store_true",
                         help="List image files in --folder that can be used with --sample, then exit.")
    args = parser.parse_args()

    if args.list_samples:
        list_samples(args.folder)
        return

    # Resolve --sample filenames against --folder and fold them into the selfie list.
    for fname in args.sample:
        resolved = os.path.join(args.folder, fname)
        if not os.path.exists(resolved):
            print(f"Sample file not found: {resolved}")
            sys.exit(1)
        args.selfie.append(resolved)

    print(f"Creating event pointing at: {args.folder}")
    event = create_event(args.folder)
    print(json.dumps(event, indent=2))
    slug = event["slug"]

    final = wait_for_ready(slug)
    print("\n=== Indexing result ===")
    print(json.dumps(final, indent=2))

    if final["status"] == "failed":
        print("\nIndexing failed — check the ML worker terminal output for the actual error.")
        sys.exit(1)

    print(f"\nphotoCount={final['photoCount']}  faceCount(from event)={final.get('faceCount')}  profileCount={final['profileCount']}")
    print("\nTo eyeball cluster quality (same person grouped correctly, no merges across "
          "different people), inspect the 'profiles' table in data/findmyshot.db, or check the "
          "matched_file_ids returned per profile in a match test below.")

    if args.selfie:
        print(f"\nTesting match with {len(args.selfie)} selfie(s): {args.selfie}")
        result = test_match(slug, args.selfie)
        print(json.dumps(result, indent=2))
    else:
        print("\nNo --selfie provided. Re-run with --selfie path/to/photo.jpg to test matching, "
              "e.g.:\n  python tools/check_album.py --folder test_photos --selfie test_photos/some_person.jpg")


if __name__ == "__main__":
    main()
