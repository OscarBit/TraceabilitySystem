import { useEffect, useRef, useState } from 'react';
import { IMAGE_INPUT_ACCEPT, uploadImageFile } from '../utils/imageUpload';
import { useToastStore } from '../store/useToastStore';

export default function PhotoCaptureInput({
  value = '',
  onChange,
  onError,
  uploadLabel = 'Subir Fotografía',
  changeLabel = 'Cambiar Fotografía',
  previewAlt = 'Vista previa',
  disabled = false,
  compact = false,
  showPreview = true,
  allowRemove = true,
  multiple = false,
  onUploadMany,
  accentClass = 'bg-gray-700 hover:bg-gray-600 border-gray-600',
}) {
  const [isUploading, setIsUploading] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [facingMode, setFacingMode] = useState('environment');
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const captureInputRef = useRef(null);

  const reportError = (message) => {
    if (onError) {
      onError(message);
    } else {
      useToastStore.getState().addToast({
        type: 'error',
        title: 'Error de fotografía',
        message,
      });
    }
  };

  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopCameraStream();
    };
  }, []);

  useEffect(() => {
    if (isCameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [isCameraOpen]);

  const handleUpload = async (file) => {
    if (!file) return;
    setIsUploading(true);
    try {
      const url = await uploadImageFile(file);
      await onChange?.(url);
    } catch (err) {
      console.error(err);
      reportError(err?.message || 'Error al subir la fotografía');
    } finally {
      setIsUploading(false);
    }
  };

  const handleUploadMany = async (files) => {
    const fileList = Array.from(files || []).filter(Boolean);
    if (fileList.length === 0) return;
    setIsUploading(true);
    try {
      const uploadedUrls = [];
      for (const file of fileList) {
        try {
          const url = await uploadImageFile(file);
          if (url) {
            uploadedUrls.push(url);
            await onChange?.(url);
          }
        } catch (err) {
          console.error(err);
          reportError(err?.message || `Error al subir ${file.name || 'la fotografía'}`);
        }
      }
      if (uploadedUrls.length > 0) {
        await onUploadMany?.(uploadedUrls);
      }
    } finally {
      setIsUploading(false);
    }
  };

  const handleFileInputChange = async (e) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;
    if (multiple) {
      await handleUploadMany(files);
    } else {
      await handleUpload(files[0]);
    }
  };

  const startCamera = async (mode = facingMode) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      captureInputRef.current?.click();
      return;
    }

    stopCameraStream();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: mode } },
        audio: false,
      });
      streamRef.current = stream;
      setIsCameraOpen(true);
    } catch (err) {
      console.error(err);
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        reportError('Permiso de cámara denegado. Habilita el acceso en tu navegador o usa "Subir Fotografía".');
      } else if (err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError') {
        reportError('No se detectó una cámara disponible. Usa "Subir Fotografía".');
      } else {
        captureInputRef.current?.click();
      }
    }
  };

  const handleSwitchCamera = async () => {
    const nextMode = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextMode);
    await startCamera(nextMode);
  };

  const handleCaptureFrame = async () => {
    const video = videoRef.current;
    if (!video) return;

    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx?.drawImage(video, 0, 0, width, height);

    stopCameraStream();
    setIsCameraOpen(false);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    if (!blob) {
      reportError('No se pudo capturar la fotografía de la cámara.');
      return;
    }
    const file = new File([blob], `camara_${Date.now()}.jpg`, { type: 'image/jpeg' });
    await handleUpload(file);
  };

  const handleCancelCamera = () => {
    stopCameraStream();
    setIsCameraOpen(false);
  };

  const btnPadding = compact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-sm';
  const isBusy = disabled || isUploading;

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <button
        type="button"
        onClick={() => startCamera(facingMode)}
        disabled={isBusy}
        className={`${btnPadding} bg-blue-700 hover:bg-blue-600 text-white font-semibold rounded-lg cursor-pointer transition disabled:opacity-50 disabled:pointer-events-none`}
      >
        {isUploading ? 'Subiendo...' : 'Tomar Foto'}
      </button>

      <label
        className={`${btnPadding} ${accentClass} border rounded-lg text-gray-100 font-semibold cursor-pointer transition ${
          isBusy ? 'opacity-50 pointer-events-none' : ''
        }`}
      >
        {isUploading ? 'Subiendo...' : (!multiple && value ? changeLabel : uploadLabel)}
        <input
          type="file"
          accept={IMAGE_INPUT_ACCEPT}
          multiple={multiple}
          className="hidden"
          onChange={handleFileInputChange}
          disabled={isBusy}
        />
      </label>

      <input
        ref={captureInputRef}
        type="file"
        accept={IMAGE_INPUT_ACCEPT}
        capture="environment"
        className="hidden"
        onChange={handleFileInputChange}
        disabled={isBusy}
        tabIndex={-1}
        aria-hidden="true"
      />

      {showPreview && value && (
        <div className="flex items-center gap-2">
          <img
            src={value}
            alt={previewAlt}
            className="w-12 h-12 object-cover rounded border border-gray-600"
          />
          {allowRemove && (
            <button
              type="button"
              onClick={() => onChange?.('')}
              disabled={isBusy}
              className="text-xs text-red-400 hover:underline cursor-pointer"
            >
              Quitar
            </button>
          )}
        </div>
      )}

      {isCameraOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-xl max-w-lg w-full p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Capturar Fotografía</h3>
              <button
                type="button"
                onClick={handleSwitchCamera}
                className="px-2.5 py-1 text-xs bg-gray-800 hover:bg-gray-700 text-gray-200 rounded border border-gray-600 cursor-pointer"
              >
                Cambiar cámara
              </button>
            </div>
            <div className="bg-black rounded-lg overflow-hidden aspect-video flex items-center justify-center">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-contain"
              />
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={handleCancelCamera}
                className="flex-1 py-2.5 bg-gray-700 hover:bg-gray-600 text-white font-bold rounded-lg cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleCaptureFrame}
                className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg cursor-pointer"
              >
                Capturar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
