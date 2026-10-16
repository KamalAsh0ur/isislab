import React from 'react';
import { t } from '../../i18n';
import { AlertCircle, ShieldAlert, Lock, CheckCircle2 } from 'lucide-react';

export interface TubeOption {
  id: string;
  name: string;
  color: string;
  border?: string;
  additive: string;
  department: string;
}

export const STANDARD_TUBES: TubeOption[] = [
  { id: 'lavender', name: 'Lavender / Purple Top', color: '#9333ea', additive: 'K2/K3 EDTA', department: 'Hematology (CBC, Blood Film, HbA1c)' },
  { id: 'light_blue', name: 'Light Blue', color: '#38bdf8', additive: '3.2% Sodium Citrate', department: 'Coagulation (PT/INR, aPTT, D-Dimer)' },
  { id: 'gold', name: 'Gold / SST', color: '#eab308', additive: 'Gel Separator & Clot Activator', department: 'Biochemistry & Serology' },
  { id: 'red', name: 'Red (Plain)', color: '#ef4444', additive: 'Silica Clot Activator', department: 'Blood Bank & Special Chemistry' },
  { id: 'green', name: 'Green Top', color: '#22c55e', additive: 'Lithium/Sodium Heparin', department: 'STAT Plasma & Electrolytes' },
  { id: 'gray', name: 'Gray Top', color: '#64748b', additive: 'Sodium Fluoride / K-Oxalate', department: 'Glucose Tolerance & Lactate' },
  { id: 'royal_blue', name: 'Royal Blue', color: '#2563eb', additive: 'Trace Elements Free', department: 'Toxicology & Trace Metals' },
  { id: 'black', name: 'Black Top', color: '#18181b', additive: 'Sodium Citrate (4:1)', department: 'Sedimentation Rate (ESR)' },
  { id: 'pink', name: 'Pink Top', color: '#ec4899', additive: 'K2 EDTA (Crossmatch)', department: 'Transfusion Medicine' },
  { id: 'pearl', name: 'Pearl / White', color: '#f8fafc', border: '#cbd5e1', additive: 'PPT (EDTA + Gel)', department: 'Molecular Diagnostics & PCR' },
];

export const parseTubeFromDescription = (desc?: string): TubeOption | null => {
  if (!desc) return null;
  const match = desc.match(/\[Tube:\s*([^\]|]+)(?:\|\s*([^\]]+))?\]/);
  if (!match) return null;
  const nameOrId = match[1].trim().toLowerCase();
  const hex = match[2]?.trim();
  const found = STANDARD_TUBES.find(t => t.id === nameOrId || t.name.toLowerCase() === nameOrId || t.name.toLowerCase().includes(nameOrId));
  if (found) return found;
  if (hex) {
    return {
      id: 'custom',
      name: match[1].trim(),
      color: hex,
      additive: 'Custom Specification',
      department: 'Custom Lab Protocol',
    };
  }
  return null;
};

export const formatTubeInDescription = (cleanDesc: string, tube: TubeOption | null): string => {
  const stripped = cleanDesc.replace(/\[Tube:[^\]]+\]\s*/g, '').trim();
  if (!tube) return stripped;
  const tag = `[Tube: ${tube.name} | ${tube.color}]`;
  return stripped ? `${tag} ${stripped}` : tag;
};

interface TubeColorPickerProps {
  selectedColor?: string;
  onSelectTube: (tube: TubeOption) => void;
  label?: string;
  strictTubeId?: string;
  strictReason?: string;
  testName?: string;
  isStrict?: boolean;
}

export const TubeColorPicker: React.FC<TubeColorPickerProps> = ({
  selectedColor,
  onSelectTube,
  label = 'Collection Tube & Cap Color',
  strictTubeId,
  strictReason,
  testName,
  isStrict = false,
}) => {
  const [customColor, setCustomColor] = React.useState('#9333ea');
  const [isCustom, setIsCustom] = React.useState(false);
  const [attemptedInvalidTube, setAttemptedInvalidTube] = React.useState<string | null>(null);

  const selectedTube = STANDARD_TUBES.find(t => t.color.toLowerCase() === selectedColor?.toLowerCase() || t.id.toLowerCase() === selectedColor?.toLowerCase());
  const strictTargetTube = strictTubeId ? STANDARD_TUBES.find(t => t.id.toLowerCase() === strictTubeId.toLowerCase()) : null;

  // Auto-enforce strict tube if mandated
  React.useEffect(() => {
    if (isStrict && strictTargetTube && (!selectedTube || selectedTube.id !== strictTargetTube.id)) {
      onSelectTube(strictTargetTube);
    }
  }, [isStrict, strictTargetTube]);

  const handleCustomApply = () => {
    if (isStrict && strictTargetTube) {
      setAttemptedInvalidTube('Custom Color');
      return;
    }
    setIsCustom(true);
    onSelectTube({
      id: 'custom',
      name: 'Custom Tube',
      color: customColor,
      additive: 'Custom Additive',
      department: 'Specialized Testing',
    });
  };

  const handleSelectTubeClick = (tube: TubeOption) => {
    if (isStrict && strictTargetTube && tube.id !== strictTargetTube.id) {
      setAttemptedInvalidTube(tube.name);
      return;
    }
    setAttemptedInvalidTube(null);
    setIsCustom(false);
    onSelectTube(tube);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <label className="block text-sm font-semibold text-gray-700 flex items-center gap-2">
          <span>{label}</span>
          {isStrict && (
            <span className="flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-900 border border-purple-300">
              <Lock className="w-3 h-3 text-purple-700" />
              ISO 6710 Non-Negotiable
            </span>
          )}
        </label>
        {selectedTube && (
          <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
            {selectedTube.department}
          </span>
        )}
      </div>

      {/* Strict Mandate Banner */}
      {isStrict && strictTargetTube && (
        <div className="p-3 bg-purple-50/90 border border-purple-200 rounded-xl flex items-start gap-2.5 text-xs text-purple-900">
          <ShieldAlert className="w-4 h-4 text-purple-700 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-bold">
              {testName ? `${testName} → ` : ''}Strict ISO 6710 Standard Container: {strictTargetTube.name} ({strictTargetTube.additive})
            </p>
            <p className="text-purple-800 text-[11px] leading-relaxed">
              {strictReason || 'Per ISO 6710 / ISO 15189 pre-analytical guidelines, this specimen container is mandatory and non-negotiable to prevent pre-analytical hemolysis, clotting, or cell artifact errors.'}
            </p>
          </div>
        </div>
      )}

      {/* Attempted Invalid Tube Alert */}
      {attemptedInvalidTube && (
        <div className="p-2.5 bg-rose-50 border border-rose-300 rounded-xl flex items-center justify-between text-xs text-rose-800 animate-shake">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>
              <strong>Selection Blocked:</strong> Cannot select &quot;{attemptedInvalidTube}&quot;. {testName || 'This test'} strictly mandates {strictTargetTube?.name || 'the standard tube'}.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setAttemptedInvalidTube(null)}
            className="text-xs underline text-rose-700 hover:text-rose-900 ml-2"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Tube visual preview badge */}
      {selectedTube && (
        <div className={`flex items-center gap-3 p-2.5 rounded-lg border transition-all ${
          isStrict ? 'border-purple-300 bg-purple-50/40 shadow-xs' : 'border-gray-200 bg-gray-50/70'
        }`}>
          <div className="relative flex items-center justify-center w-8 h-10">
            {/* Tube Cap */}
            <div
              className="absolute top-0 w-6 h-3 rounded-t-sm shadow-sm"
              style={{
                backgroundColor: selectedTube.color,
                border: selectedTube.border ? `1px solid ${selectedTube.border}` : '1px solid rgba(0,0,0,0.15)',
              }}
            />
            {/* Tube Body */}
            <div className="absolute top-3 w-5 h-7 rounded-b-md border border-gray-300 bg-gradient-to-b from-white/90 to-blue-50/60 shadow-inner flex flex-col justify-end items-center pb-1">
              <div className="w-3 h-0.5 bg-red-400/70 rounded-full" />
            </div>
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-gray-900 truncate flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: selectedTube.color }} />
              {selectedTube.name}
              {isStrict && (
                <span className="text-[10px] font-bold text-purple-700 bg-purple-100 px-1.5 py-0.5 rounded flex items-center gap-0.5">
                  <CheckCircle2 className="w-3 h-3 text-purple-700" />
                  ISO Certified
                </span>
              )}
            </p>
            <p className="text-xs text-gray-600 truncate">
              <strong>{t('samples.additive')}</strong> {selectedTube.additive}
            </p>
          </div>
        </div>
      )}

      {/* Palette selector grid */}
      <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
        {STANDARD_TUBES.map((tube) => {
          const isCurrent = (selectedColor?.toLowerCase() === tube.color.toLowerCase() || selectedColor?.toLowerCase() === tube.id.toLowerCase()) && !isCustom;
          const isAllowed = !isStrict || (strictTargetTube && tube.id === strictTargetTube.id);

          return (
            <button
              key={tube.id}
              type="button"
              onClick={() => handleSelectTubeClick(tube)}
              disabled={isStrict && !isAllowed}
              title={
                !isAllowed
                  ? `Blocked: Non-negotiable ISO mandate requires ${strictTargetTube?.name}`
                  : `${tube.name} (${tube.additive}) - ${tube.department}`
              }
              className={`group relative flex flex-col items-center p-1.5 rounded-lg border text-center transition-all focus:outline-none ${
                isCurrent
                  ? 'border-purple-600 bg-purple-50 shadow-sm ring-2 ring-purple-500 font-bold'
                  : !isAllowed
                  ? 'opacity-35 cursor-not-allowed bg-slate-100 border-slate-200'
                  : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50 cursor-pointer'
              }`}
            >
              {/* Tube Cap Swatch */}
              <div
                className="w-6 h-6 rounded-md shadow-sm transition-transform group-hover:scale-105 flex items-center justify-center relative"
                style={{
                  backgroundColor: tube.color,
                  border: tube.border ? `1px solid ${tube.border}` : '1px solid rgba(0,0,0,0.12)',
                }}
              >
                {isCurrent && (
                  <svg className="w-3.5 h-3.5 text-white drop-shadow-sm" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                  </svg>
                )}
                {!isAllowed && (
                  <Lock className="w-3 h-3 text-slate-500 absolute" />
                )}
              </div>
              <span className="mt-1 text-[10px] font-medium text-gray-600 truncate w-full">
                {tube.name.split(' ')[0]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Custom Color Selector (Disabled if strict) */}
      {!isStrict && (
        <div className="flex items-center gap-2 pt-1">
          <label className="text-xs text-gray-500 flex items-center gap-1.5 cursor-pointer">
            <input
              type="color"
              value={customColor}
              onChange={(e) => {
                setCustomColor(e.target.value);
                setIsCustom(true);
                onSelectTube({
                  id: 'custom',
                  name: 'Custom Tube',
                  color: e.target.value,
                  additive: 'Custom Tube Formula',
                  department: 'Custom / Other',
                });
              }}
              className="w-6 h-6 p-0 border border-gray-300 rounded cursor-pointer"
            />
            <span>{t('samples.customTubeColor')}</span>
          </label>
          {isCustom && (
            <span className="text-xs font-semibold text-blue-600 bg-blue-50 px-2 py-0.5 rounded">
              Selected: {customColor}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
