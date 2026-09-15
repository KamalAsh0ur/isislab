import React from 'react';
import type { TestDefinition } from '../../types/catalog';

interface DynamicResultInputProps {
  value: string;
  onChange: (val: string) => void;
  onBlur: () => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
  disabled: boolean;
  testDef?: TestDefinition;
  isSaving: boolean;
}

export const DynamicResultInput: React.FC<DynamicResultInputProps> = ({
  value,
  onChange,
  onBlur,
  onKeyDown,
  disabled,
  testDef,
  isSaving
}) => {
  const resultType = testDef?.result_type || 'NUMERIC';

  const baseInputClass = `block w-full rounded-md border-0 py-1.5 text-gray-900 shadow-sm ring-1 ring-inset ${
    isSaving ? 'ring-blue-300 bg-blue-50' : 'ring-gray-300 focus:ring-2 focus:ring-inset focus:ring-blue-600'
  } sm:text-sm sm:leading-6 px-2`;

  if (resultType === 'QUALITATIVE') {
    return (
      <select
        className={baseInputClass}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        onKeyDown={onKeyDown}
        disabled={disabled}
      >
        <option value="">-- Select --</option>
        <option value="POSITIVE">Positive</option>
        <option value="NEGATIVE">Negative</option>
        <option value="REACTIVE">Reactive</option>
        <option value="NON-REACTIVE">Non-Reactive</option>
        <option value="EQUIVOCAL">Equivocal</option>
      </select>
    );
  }

  if (resultType === 'TEXT') {
    return (
      <textarea
        className={`${baseInputClass} resize-y min-h-[40px]`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        onKeyDown={onKeyDown}
        disabled={disabled}
        rows={2}
      />
    );
  }

  if (resultType === 'CULTURE') {
    return (
      <div className="text-xs text-blue-600 font-semibold cursor-pointer hover:underline" onClick={() => {/* Open Culture Modal */}}>
        Enter Culture Details ↗
      </div>
    );
  }

  // Default NUMERIC or CALCULATED
  return (
    <input
      type="text"
      className={`${baseInputClass} w-24 text-right font-mono`}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
      disabled={disabled || resultType === 'CALCULATED'}
    />
  );
};
