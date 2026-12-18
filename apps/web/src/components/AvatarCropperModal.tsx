"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Move, X, ZoomIn } from "lucide-react";
import { useI18n } from "@/components/I18nProvider";

export interface AvatarCropperModalProps {
  open: boolean;
  imageSrc: string | null;
  onCancel: () => void;
  onSave: (dataUrl: string) => void;
}

const PREVIEW_SIZE = 240;
const OUTPUT_SIZE = 256;

export function AvatarCropperModal({
  open,
  imageSrc,
  onCancel,
  onSave,
}: AvatarCropperModalProps) {
  const { locale } = useI18n();
  const [mounted, setMounted] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const dragStartRef = useRef<{
    clientX: number;
    clientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open || !imageSrc) {
      setImgLoaded(false);
      return;
    }
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setImgLoaded(false);

    const img = new Image();
    img.onload = () => {
      imageRef.current = img;
      setImgLoaded(true);
    };
    img.src = imageSrc;
  }, [open, imageSrc]);

  const drawCanvas = useCallback(
    (
      targetCanvas: HTMLCanvasElement,
      targetSize: number,
      currentZoom: number,
      currentOffset: { x: number; y: number },
    ) => {
      const img = imageRef.current;
      const ctx = targetCanvas.getContext("2d");
      if (!img || !ctx) return;

      ctx.clearRect(0, 0, targetSize, targetSize);
      ctx.fillStyle = "#141615";
      ctx.fillRect(0, 0, targetSize, targetSize);

      const baseScale = Math.max(
        targetSize / img.width,
        targetSize / img.height,
      );
      const scale = baseScale * currentZoom;
      const drawW = img.width * scale;
      const drawH = img.height * scale;

      const ratio = targetSize / PREVIEW_SIZE;
      const cx = targetSize / 2 + currentOffset.x * ratio;
      const cy = targetSize / 2 + currentOffset.y * ratio;

      ctx.drawImage(img, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
    },
    [],
  );

  useEffect(() => {
    if (!open || !imgLoaded || !canvasRef.current) return;
    drawCanvas(canvasRef.current, PREVIEW_SIZE, zoom, offset);
  }, [open, imgLoaded, zoom, offset, drawCanvas]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.clientX;
    const dy = e.clientY - dragStartRef.current.clientY;
    setOffset({
      x: dragStartRef.current.origX + dx,
      y: dragStartRef.current.origY + dy,
    });
  };

  const handlePointerUp = () => {
    setDragging(false);
    dragStartRef.current = null;
  };

  const handleConfirmSave = () => {
    if (!imgLoaded) return;
    const out = document.createElement("canvas");
    out.width = OUTPUT_SIZE;
    out.height = OUTPUT_SIZE;
    drawCanvas(out, OUTPUT_SIZE, zoom, offset);
    const dataUrl = out.toDataURL("image/jpeg", 0.85);
    onSave(dataUrl);
  };

  if (!mounted || !open || !imageSrc) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[9999] flex items-center justify-center overflow-y-auto bg-[#141615]/80 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-[360px] rounded-[32px] bg-white p-5 text-center shadow-2xl">
        <div className="flex items-center justify-between">
          <span className="text-sm font-black text-[#141615]">
            {locale === "en" ? "Adjust Profile Photo" : "ปรับตำแหน่งรูปโปรไฟล์"}
          </span>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F2F4F2] text-[#4B524C] hover:bg-[#E5E8E5]"
          >
            <X size={15} />
          </button>
        </div>

        <p className="mt-1 flex items-center justify-center gap-1 text-[11px] font-semibold text-[#5A625B]">
          <Move size={12} />
          <span>
            {locale === "en"
              ? "Drag to reposition & slide to zoom"
              : "ลากเพื่อเลื่อนตำแหน่งและเลื่อนแถบเพื่อซูม"}
          </span>
        </p>

        {/* Circular 240x240 Preview Mask */}
        <div className="relative mx-auto mt-4 h-[240px] w-[240px] overflow-hidden rounded-full bg-[#141615] ring-4 ring-[#6CE052] shadow-lg">
          <canvas
            ref={canvasRef}
            width={PREVIEW_SIZE}
            height={PREVIEW_SIZE}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="h-full w-full cursor-grab touch-none active:cursor-grabbing"
          />
        </div>

        {/* Zoom Slider (1.0x - 3.0x) */}
        <div className="mt-4 flex items-center gap-3 rounded-2xl bg-[#F6F7F6] px-3.5 py-2.5">
          <ZoomIn size={16} className="shrink-0 text-[#5A625B]" />
          <input
            type="range"
            min="1"
            max="3"
            step="0.05"
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            aria-label="Zoom"
            className="w-full accent-[#2EA63A]"
          />
          <span className="tabular-nums w-10 shrink-0 text-right text-xs font-extrabold text-[#141615]">
            {zoom.toFixed(1)}x
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-full bg-[#F2F4F2] py-2.5 text-xs font-extrabold text-[#141615]"
          >
            {locale === "en" ? "Cancel" : "ยกเลิก"}
          </button>
          <button
            type="button"
            disabled={!imgLoaded}
            onClick={handleConfirmSave}
            className="tino-green-btn inline-flex items-center justify-center gap-1.5 rounded-full py-2.5 text-xs font-extrabold text-white disabled:opacity-50"
          >
            <Check size={14} strokeWidth={3} />
            <span>{locale === "en" ? "Save Photo" : "บันทึกรูป"}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default AvatarCropperModal;
