import React from 'react';
import { formatPlate } from '../fleet/fleetUtils';

/**
 * Compact Indian number-plate badge: dark-blue "IND" strip + monospace plate.
 */
export default function OwnerPlateBadge({ plate, size = 'sm', className = '' }) {
  const text = formatPlate(plate);
  const lg = size === 'lg';
  return (
    <span
      className={`inline-flex h-5 min-w-0 shrink-0 items-center overflow-hidden rounded-md border border-[#CBD5E1] bg-white ${
        lg ? 'h-6' : ''
      } ${className}`}
      title={text}
    >
      <span
        className={`inline-flex h-full shrink-0 items-center bg-[#0B1E3B] px-1 text-[8.5px] font-bold uppercase leading-none tracking-[0.04em] text-white ${
          lg ? 'text-[9px]' : ''
        }`}
      >
        IND
      </span>
      <span
        className={`truncate px-1.5 font-mono text-[10.5px] font-bold leading-none tracking-[0.01em] text-[#0F172A] ${
          lg ? 'text-[11.5px]' : ''
        }`}
      >
        {text}
      </span>
    </span>
  );
}

export { OwnerPlateBadge };
