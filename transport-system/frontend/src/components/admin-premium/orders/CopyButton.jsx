import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';

async function copyText(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  if (typeof document === 'undefined') throw new Error('Clipboard unavailable');
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  document.body.removeChild(ta);
}

/**
 * Small copy-to-clipboard icon button with a transient copied state.
 * Used for Booking No, Trip ID, customer phone and driver mobile.
 */
export default function CopyButton({
  text,
  label = 'Copy',
  title,
  variant = 'light',
  className = '',
}) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  if (!text) return null;

  const handleClick = async (e) => {
    e.stopPropagation();
    try {
      await copyText(String(text));
      setCopied(true);
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  const look =
    variant === 'dark'
      ? 'text-white/65 hover:bg-white/10 hover:text-white focus-visible:ring-white/40'
      : 'text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A] focus-visible:ring-[#F59E0B]/40';

  return (
    <button
      type="button"
      onClick={handleClick}
      title={copied ? 'Copied!' : title || label}
      aria-label={copied ? 'Copied' : title || label}
      className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition-colors focus:outline-none focus-visible:ring-2 ${look} ${className}`}
    >
      {copied ? (
        <Check className="h-3.5 w-3.5 text-[#059669]" aria-hidden="true" />
      ) : (
        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
      )}
    </button>
  );
}
