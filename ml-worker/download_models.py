"""
Downloads AuraFace-v1 models from Hugging Face into ml-worker/models/
Repo: fal/AuraFace-v1
"""
import os
import sys
from pathlib import Path

def download_auraface():
    models_dir = Path(__file__).parent / "models"
    models_dir.mkdir(parents=True, exist_ok=True)
    
    print(f"Ensuring AuraFace models in: {models_dir}")
    
    try:
        from huggingface_hub import hf_hub_download
    except ImportError:
        print("Please install huggingface_hub: pip install huggingface_hub")
        sys.exit(1)

    repo_id = "fal/AuraFace-v1"
    required_files = [
        "scrfd_10g_bnkps.onnx",
        "glintr100.onnx"
    ]
    
    for filename in required_files:
        dest_path = models_dir / filename
        if dest_path.exists():
            print(f"[OK] {filename} already exists ({dest_path.stat().st_size / (1024*1024):.1f} MB)")
            continue
            
        print(f"Downloading {filename} from {repo_id}...")
        downloaded = hf_hub_download(
            repo_id=repo_id,
            filename=filename,
            local_dir=str(models_dir)
        )
        print(f"[OK] Downloaded {filename} -> {downloaded}")

if __name__ == "__main__":
    download_auraface()
