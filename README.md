# FindMyShot

Find your own photos in a big trip album by taking a selfie.

After a trek, someone ends up with a folder of 800 photos and everyone asks "which ones am I in?" Point FindMyShot at that folder. It scans the faces once, and then each person can pull out just their photos.

It runs entirely on your laptop. Photos, selfies and face data are never uploaded anywhere.

## Install

You need [Node.js](https://nodejs.org) 20 or newer, [Python](https://www.python.org/downloads/) 3.10 or newer, and about 1 GB of free disk space.

```
npm run setup
```

This installs everything into this folder and downloads the face models (about 280 MB). You only need to do it once.

## Use

```
npm start
```

1. Open http://localhost:3000
2. Give the album a name and paste the full path of your photo folder.
3. Wait for the scan. It runs on your CPU, so expect about an hour for 800 phone photos. Keep the window open.
4. Open the album, take a selfie or upload one, and download your photos.

JPG, PNG, WebP and iPhone HEIC photos work. Subfolders are not scanned.

### Let friends use it on the same Wi-Fi

```
npm run share
```

New albums now show a QR code that phones on the same Wi-Fi can open. Anyone else needs the album passcode. Your firewall may ask you to allow Node.js.

Phone browsers block the live camera on local addresses, so friends upload a selfie instead. Traffic on your Wi-Fi is not encrypted, so only do this on a network you trust. Do not put FindMyShot on the public internet.

## Privacy

Face data is sensitive. Get people's consent before scanning photos of them, and check your local law if you use this for more than friends and family.

- Everything is kept in the `data/` folder: albums, face data and small preview copies of your photos.
- Selfies are used for the search and not saved.
- Deleting an album deletes its face data and previews. Your original photos are never changed.
- Anyone can remove their own face data from the results page after a match.
- Only a browser on this laptop can create, list or delete albums. It does not need the passcode.

## Limits

- Matching is not perfect. Side views, sunglasses, helmets and tiny faces in group shots can be missed, and lookalikes can be mixed up.
- If a selfie has several faces, the largest one is used.
- A scan that is interrupted has to be started again.

## Settings

Copy `.env.example` to `.env` to change the port or data folder.

The face settings are environment variables: `FMS_CLUSTER_THRESHOLD` (0.20), `FMS_CLUSTER_LINKAGE` (complete), `FMS_MIN_FACE_SCORE` (0.85) and `FMS_MATCH_THRESHOLD` (0.52). Raise the match threshold if you see other people's photos.

## Development

```
npm test                 # API tests
.venv/bin/python -m unittest discover ml-worker/tests    # face grouping tests
```

On Windows, use `.venv\Scripts\python` for the second one.

| Folder | What it does |
| --- | --- |
| `ml-worker/` | Python: finds, groups and matches faces |
| `api/` | Node.js: albums, passcodes and photo files (SQLite) |
| `web/` | React screens |

## License

Copyright (C) 2026 Jatin Shimpi. Licensed under the [GNU AGPL v3.0](LICENSE).

You can use, change and share FindMyShot for free. If you distribute it, or let people use your modified version over a network, you must share your source code under the same license.

## Credits

Face models: [AuraFace-v1](https://huggingface.co/fal/AuraFace-v1) by fal, Apache 2.0.
