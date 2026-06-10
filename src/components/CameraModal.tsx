import React from 'react';

interface CameraModalProps {
  videoRef: React.RefObject<HTMLVideoElement>;
  onCapture: () => void;
  onClose: () => void;
}

/**
 * CameraModal — shows a live webcam preview with Capture / Cancel buttons.
 * Works on both desktop (webcam) and mobile (rear camera).
 */
export default function CameraModal({ videoRef, onCapture, onClose }: CameraModalProps) {
  return (
    <div className="fixed inset-0 bg-black/80 z-[9999] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-gray-200 bg-gray-50">
          <span className="text-sm font-semibold text-gray-700 flex items-center gap-2">
            <span className="inline-block w-2 h-2 rounded-full bg-red-500 animate-pulse" />
            Camera Live
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition text-xl leading-none"
          >
            ✕
          </button>
        </div>

        {/* Video */}
        <div className="relative bg-black aspect-video">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover"
          />
        </div>

        {/* Footer */}
        <div className="px-5 py-3 flex justify-between items-center bg-gray-50 border-t border-gray-200">
          <span className="text-xs text-gray-500">Point camera at the product &amp; press the button</span>
          <div className="flex gap-4 items-center">
            <button
              type="button"
              onClick={onCapture}
              className="text-sm bg-cyan-600 text-white px-4 py-1.5 rounded hover:bg-cyan-700 transition"
            >
              Take Photo
            </button>
            <button
              type="button"
              onClick={onClose}
              className="text-sm text-red-600 hover:text-red-800 font-medium transition"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
