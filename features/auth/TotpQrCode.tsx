'use client';

import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy } from 'lucide-react';

interface TotpQrCodeProps {
  secret: string;
  otpauthUri: string;
}

export default function TotpQrCode({ secret, otpauthUri }: TotpQrCodeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const qrError = failedUri === otpauthUri;

  useEffect(() => {
    let active = true;

    if (!canvasRef.current || !otpauthUri) return;

    QRCode.toCanvas(
      canvasRef.current,
      otpauthUri,
      {
        width: 176,
        margin: 1,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      },
      (err) => {
        if (active) {
          setFailedUri(err ? otpauthUri : null);
        }
      }
    );

    return () => {
      active = false;
    };
  }, [otpauthUri]);

  const formattedSecret = secret.replace(/(.{4})/g, '$1 ').trim();

  const handleCopySecret = async () => {
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure in restricted contexts
    }
  };

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-950/75 p-4 flex flex-col items-center gap-3.5">
      {!qrError ? (
        <div className="rounded-xl bg-white p-2.5 shadow-md ring-1 ring-slate-200/80">
          <canvas
            ref={canvasRef}
            width={176}
            height={176}
            aria-label="کد QR برای ثبت در برنامه Authenticator"
            className="block rounded-md"
          />
        </div>
      ) : (
        <div className="rounded-xl border border-amber-700/60 bg-amber-950/40 px-3 py-2 text-xs text-amber-200 text-center">
          نمایش QR کد با خطا مواجه شد؛ می‌توانید کلید زیر را به‌صورت دستی در برنامه Authenticator وارد کنید.
        </div>
      )}

      <div className="w-full space-y-1.5">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>کلید ثبت دستی (Setup Key)</span>
          <button
            type="button"
            onClick={handleCopySecret}
            className="inline-flex items-center gap-1 text-teal-400 hover:text-teal-300 font-medium cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>کپی شد</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>کپی کلید</span>
              </>
            )}
          </button>
        </div>
        <div
          dir="ltr"
          className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-center font-mono text-xs tracking-wider text-slate-200 select-all break-all"
        >
          {formattedSecret}
        </div>
      </div>
    </div>
  );
}
