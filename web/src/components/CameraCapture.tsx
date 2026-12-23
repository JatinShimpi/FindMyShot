import { useRef, useState, useEffect } from 'react';
import { Camera, RefreshCw, Upload, ChevronRight, AlertCircle } from 'lucide-react';

interface CameraCaptureProps {
  onCaptureComplete: (blobs: Blob[]) => void;
  isProcessing: boolean;
}

const STEPS = [
  { id: 'front', title: 'Front Face', instruction: 'Look directly at the camera' },
  { id: 'left', title: 'Left Angle', instruction: 'Turn your face slightly to the left' },
  { id: 'right', title: 'Right Angle', instruction: 'Turn your face slightly to the right' }
];

export const CameraCapture: React.FC<CameraCaptureProps> = ({ onCaptureComplete, isProcessing }) => {
  const [mode, setMode] = useState<'camera' | 'upload'>('camera');
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [capturedBlobs, setCapturedBlobs] = useState<Blob[]>([]);
  const [capturedPreviews, setCapturedPreviews] = useState<string[]>([]);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [streamActive, setStreamActive] = useState(false);
  const [attestationChecked, setAttestationChecked] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (mode === 'camera') {
      startCamera();
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [mode]);

  const startCamera = async () => {
    setCameraError(null);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Camera access not supported by this browser. Please use photo upload.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
        setStreamActive(true);
      }
    } catch (err: any) {
      console.error('Camera start error:', err);
      setCameraError(err.message || 'Unable to access camera.');
      setMode('upload');
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    setStreamActive(false);
  };

  const handleSnap = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(blob => {
      if (!blob) return;
      const previewUrl = URL.createObjectURL(blob);
      const newBlobs = [...capturedBlobs, blob];
      const newPreviews = [...capturedPreviews, previewUrl];
      setCapturedBlobs(newBlobs);
      setCapturedPreviews(newPreviews);

      if (currentStepIndex < STEPS.length - 1) {
        setCurrentStepIndex(prev => prev + 1);
      }
    }, 'image/jpeg', 0.92);
  };

  const handleRetakeAll = () => {
    capturedPreviews.forEach(url => URL.revokeObjectURL(url));
    setCapturedBlobs([]);
    setCapturedPreviews([]);
    setCurrentStepIndex(0);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files) return;
    const files = Array.from(e.target.files).slice(0, 3);
    const newBlobs: Blob[] = [];
    const newPreviews: string[] = [];

    files.forEach(file => {
      newBlobs.push(file);
      newPreviews.push(URL.createObjectURL(file));
    });

    setCapturedBlobs(newBlobs);
    setCapturedPreviews(newPreviews);
  };

  const handleSubmit = () => {
    if (capturedBlobs.length === 0) return;
    stopCamera();
    onCaptureComplete(capturedBlobs);
  };

  return (
    <div className="w-full max-w-lg mx-auto bg-neutral-900 border border-neutral-800 rounded-xl p-6 shadow-xl">
      {/* Mode Switcher */}
      <div className="flex items-center justify-between border-b border-neutral-800 pb-4 mb-5">
        <div>
          <h3 className="font-semibold text-lg text-white">Take a few selfies</h3>
          <p className="text-xs text-neutral-400 mt-0.5">More angles help find photos where you look away.</p>
        </div>
        <div className="flex bg-neutral-950 p-1 rounded-lg border border-neutral-800 text-xs font-medium">
          <button
            onClick={() => setMode('camera')}
            className={`px-3 py-1.5 rounded-md transition-colors ${mode === 'camera' ? 'bg-white text-black' : 'text-neutral-400 hover:text-white'}`}
          >
            Camera
          </button>
          <button
            onClick={() => setMode('upload')}
            className={`px-3 py-1.5 rounded-md transition-colors ${mode === 'upload' ? 'bg-white text-black' : 'text-neutral-400 hover:text-white'}`}
          >
            Upload
          </button>
        </div>
      </div>

      {cameraError && (
        <div className="mb-4 p-3 bg-neutral-950 border border-neutral-800 rounded-lg flex items-start gap-2.5 text-xs text-neutral-300">
          <AlertCircle className="w-4 h-4 text-white shrink-0 mt-0.5" />
          <span>{cameraError} Switched to photo upload mode.</span>
        </div>
      )}

      {/* Step Indicators */}
      <div className="grid grid-cols-3 gap-2 mb-5">
        {STEPS.map((step, idx) => {
          const isDone = idx < capturedBlobs.length;
          const isActive = idx === currentStepIndex && capturedBlobs.length < STEPS.length;
          return (
            <div
              key={step.id}
              className={`p-2 rounded-lg border text-center transition-all ${
                isDone
                  ? 'border-white bg-white/10 text-white'
                  : isActive
                  ? 'border-neutral-500 bg-neutral-800 text-white'
                  : 'border-neutral-800 bg-neutral-950/50 text-neutral-600'
              }`}
            >
              <div className="text-[10px] font-mono uppercase tracking-wider">Angle {idx + 1}</div>
              <div className="text-xs font-semibold mt-0.5 truncate">{step.title}</div>
            </div>
          );
        })}
      </div>

      {mode === 'camera' ? (
        <div className="space-y-4">
          {/* Viewfinder */}
          <div className="relative aspect-[4/3] rounded-lg overflow-hidden bg-black border border-neutral-800 flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              className="w-full h-full object-cover scale-x-[-1]"
            />
            {/* Face Oval Overlay Guide */}
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              <div className="w-48 h-64 border-2 border-dashed border-white/60 rounded-[50%] flex items-center justify-center">
                <span className="text-[10px] font-mono uppercase tracking-wider text-white/80 bg-black/60 px-2 py-0.5 rounded">
                  Fit face inside oval
                </span>
              </div>
            </div>

            {/* Current Step Instruction Banner */}
            {capturedBlobs.length < STEPS.length && (
              <div className="absolute bottom-3 left-3 right-3 bg-black/80 backdrop-blur border border-neutral-800 rounded-lg p-2.5 text-center">
                <p className="text-xs font-medium text-white">
                  Step {currentStepIndex + 1} of 3: {STEPS[currentStepIndex].instruction}
                </p>
              </div>
            )}
          </div>

          {/* Camera Buttons */}
          <div className="flex items-center justify-between gap-3 pt-2">
            {capturedBlobs.length > 0 ? (
              <button
                type="button"
                onClick={handleRetakeAll}
                className="px-3.5 py-2 text-xs font-medium text-neutral-400 hover:text-white border border-neutral-800 hover:border-neutral-700 rounded-lg flex items-center gap-1.5 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Retake
              </button>
            ) : <div />}

            {capturedBlobs.length < STEPS.length ? (
              <button
                type="button"
                onClick={handleSnap}
                disabled={!streamActive}
                className="flex-1 max-w-[200px] py-2.5 px-4 bg-white hover:bg-neutral-200 text-black font-semibold text-sm rounded-lg flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                <Camera className="w-4 h-4" /> Snap Angle {currentStepIndex + 1}
              </button>
            ) : null}

            {capturedBlobs.length > 0 && (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={isProcessing}
                className="flex-1 py-2.5 px-4 bg-white hover:bg-neutral-200 text-black font-semibold text-sm rounded-lg flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
              >
                {isProcessing ? 'Searching...' : `Search (${capturedBlobs.length} pose${capturedBlobs.length > 1 ? 's' : ''})`}
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      ) : (
        /* Upload Mode */
        <div className="space-y-4">
          <label className="border-2 border-dashed border-neutral-800 hover:border-neutral-700 bg-neutral-950/60 rounded-xl p-8 flex flex-col items-center justify-center cursor-pointer transition-colors text-center">
            <Upload className="w-8 h-8 text-neutral-400 mb-2 stroke-[1.5]" />
            <span className="text-sm font-medium text-white">Click to upload 1 to 3 photos of yourself</span>
            <span className="text-xs text-neutral-500 mt-1">Select front, left, or right profile photos (JPG, PNG or HEIC)</span>
            <input
              type="file"
              accept="image/*,.heic,.heif"
              multiple
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>

          <label className="flex items-start gap-2.5 p-3 rounded-lg border border-neutral-800 bg-neutral-950/80 cursor-pointer">
            <input
              type="checkbox"
              checked={attestationChecked}
              onChange={e => setAttestationChecked(e.target.checked)}
              className="mt-0.5 rounded border-neutral-700 bg-neutral-900 text-white focus:ring-0 focus:outline-none"
            />
            <span className="text-xs text-neutral-300 leading-relaxed">
              I self-attest that these uploaded photos are images of myself for facial retrieval.
            </span>
          </label>

          <button
            type="button"
            onClick={handleSubmit}
            disabled={capturedBlobs.length === 0 || !attestationChecked || isProcessing}
            className="w-full py-2.5 bg-white hover:bg-neutral-200 text-black font-semibold text-sm rounded-lg flex items-center justify-center gap-2 transition-colors disabled:opacity-40"
          >
            {isProcessing ? 'Searching...' : `Find My Photos (${capturedBlobs.length} selected)`}
          </button>
        </div>
      )}

      {/* Captured Thumbnails Preview */}
      {capturedPreviews.length > 0 && (
        <div className="mt-5 pt-4 border-t border-neutral-800">
          <div className="text-xs font-mono uppercase tracking-wider text-neutral-400 mb-2.5">
            Captured References ({capturedPreviews.length})
          </div>
          <div className="flex gap-2.5">
            {capturedPreviews.map((url, i) => (
              <div key={i} className="relative w-16 h-16 rounded-lg overflow-hidden border border-neutral-700 bg-neutral-950">
                <img src={url} alt={`Reference ${i+1}`} className="w-full h-full object-cover" />
                <span className="absolute bottom-0 inset-x-0 bg-black/70 text-[9px] text-center font-mono py-0.5 text-white">
                  Angle {i+1}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
