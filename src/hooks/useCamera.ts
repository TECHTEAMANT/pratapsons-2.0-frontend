import { useState, useRef, useEffect } from 'react';

/**
 * useCamera — shared hook to open the device webcam,
 * capture a JPEG frame, and return it as a base64 data-URL.
 *
 * Usage:
 *   const { cameraOpen, videoRef, openCamera, closeCamera, capturePhoto } = useCamera();
 *   <button onClick={openCamera}>Take Photo</button>
 *   {cameraOpen && <video ref={videoRef} autoPlay playsInline muted />}
 *   <button onClick={() => capturePhoto(dataUrl => addPhoto(dataUrl))}>Capture</button>
 */
export function useCamera() {
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Attach stream to video element whenever camera opens
  useEffect(() => {
    if (cameraOpen && streamRef.current && videoRef.current) {
      videoRef.current.srcObject = streamRef.current;
      const p = videoRef.current.play();
      if (p && typeof p.then === 'function') p.catch(() => {});
    }
  }, [cameraOpen]);

  // Stop stream on unmount
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  const openCamera = async () => {
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera not supported by this browser');
      return;
    }
    
    let stream;
    try {
      // Try rear camera first (mobile) with high resolution
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
    } catch (err: any) {
      // If rear camera or high res fails (e.g. desktop webcam without 'environment' facing mode), try any camera
      console.log('Falling back to default camera config:', err.message);
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      } catch (fallbackErr: any) {
        const msg = fallbackErr?.message || fallbackErr?.name || 'Permission denied';
        let helperText = '';
        if (msg.toLowerCase().includes('not found') || fallbackErr?.name === 'NotFoundError') {
          helperText = ' (No webcam found. Check Windows Privacy settings -> Camera -> "Let apps access your camera", or ensure it is not disabled in Device Manager.)';
        } else if (msg.toLowerCase().includes('readable') || msg.toLowerCase().includes('track') || fallbackErr?.name === 'NotReadableError') {
          helperText = ' (Camera is being used by another app like Zoom/Meet, or is blocked by antivirus.)';
        } else if (msg.toLowerCase().includes('denied') || msg.toLowerCase().includes('notallowed')) {
          helperText = ' (Browser permission denied. Click the camera icon in your browser address bar to allow.)';
        }
        
        setCameraError('Could not access camera: ' + msg + helperText);
        return;
      }

    }
    
    if (stream) {
      streamRef.current = stream;
      setCameraOpen(true);
    }
  };

  const closeCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
    setCameraError('');
  };

  /** Captures the current video frame and calls onCapture(base64DataUrl) */
  const capturePhoto = (onCapture: (dataUrl: string) => void, quality = 0.92) => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      onCapture(dataUrl);
    }
    closeCamera();
  };

  return { cameraOpen, cameraError, videoRef, openCamera, closeCamera, capturePhoto };
}
