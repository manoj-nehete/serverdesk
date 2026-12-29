import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export function TotpQrCode(props: { otpauthUri: string; size?: number }) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(props.otpauthUri, {
      width: props.size ?? 160,
      margin: 2,
      color: {
        dark: '#09090b',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [props.otpauthUri, props.size]);

  if (!dataUrl) return null;

  return (
    <div
      style={{
        display: 'inline-block',
        padding: 6,
        background: '#ffffff',
        border: '1px solid var(--border-strong)',
      }}
    >
      <img
        src={dataUrl}
        alt="2FA Authenticator QR Code"
        width={props.size ?? 160}
        height={props.size ?? 160}
        style={{ display: 'block' }}
      />
    </div>
  );
}
