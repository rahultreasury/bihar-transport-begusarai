/**
 * StagePreviewBanner.jsx
 * ---------------------------------------------------------------------------
 * Small, non-blocking banner shown when an operator opens a lifecycle stage
 * whose prerequisite is not met yet.
 *
 * The stage still renders a real view (read-only / preview). Only the mutating
 * action controls inside that view stay gated by the server's readiness /
 * available_actions checks.
 */

import React from 'react';
import { Eye } from 'lucide-react';

export default function StagePreviewBanner({ stage, label, requirement, className = '' }) {
  if (!stage) return null;
  const lockedStates = ['locked', 'upcoming', 'unavailable', 'blocked'];
  if (!lockedStates.includes(String(stage.state || '').toLowerCase())) return null;

  const stageLabel = label || stage.label || stage.short || stage.key || 'This stage';
  const required = requirement
    || stage.requirement
    || 'Complete the preceding operational steps first.';

  return (
    <div
      role="status"
      data-testid="stage-preview-banner"
      className={`flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900 ${className}`}
    >
      <Eye size={15} className="mt-0.5 shrink-0 text-amber-600" aria-hidden="true" />
      <div className="min-w-0 text-[12px] leading-snug">
        <p className="font-semibold">
          Preview only — {stageLabel} is not available yet.
        </p>
        <p className="mt-0.5 text-amber-800">
          <span className="font-semibold">Required:</span> {required}. You can inspect this view,
          but actions stay disabled until the prerequisite is met.
        </p>
      </div>
    </div>
  );
}
