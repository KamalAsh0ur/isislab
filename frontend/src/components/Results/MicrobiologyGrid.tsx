import React, { useState } from 'react';
import type { CultureResult, Organism, Antibiogram } from '../../types/result';
import { Button } from '../common/Button';

interface MicrobiologyGridProps {
  culture: CultureResult;
  onSave: (culture: CultureResult) => void;
  disabled?: boolean;
}

const ANTIBIOTICS = ['Ampicillin', 'Amoxicillin/Clavulanate', 'Cefuroxime', 'Ceftriaxone', 'Cefepime', 'Meropenem', 'Amikacin', 'Gentamicin', 'Ciprofloxacin', 'Levofloxacin', 'Nitrofurantoin', 'Trimethoprim/Sulfamethoxazole'];

export const MicrobiologyGrid: React.FC<MicrobiologyGridProps> = ({ culture, onSave, disabled }) => {
  const [localCulture, setLocalCulture] = useState<CultureResult>(culture);

  const handleAddOrganism = () => {
    setLocalCulture(prev => ({
      ...prev,
      organisms: [
        ...prev.organisms,
        {
          organism_name: 'Escherichia coli',
          colony_count: '10^5 CFU/mL',
          antibiograms: ANTIBIOTICS.map(name => ({
            antibiotic_name: name,
            mic: '',
            susceptibility: 'S'
          }))
        }
      ]
    }));
  };

  const updateAntibiogram = (orgIndex: number, abxIndex: number, field: keyof Antibiogram, value: string) => {
    setLocalCulture(prev => {
      const updated = { ...prev };
      const organisms = [...updated.organisms];
      const org = { ...organisms[orgIndex] };
      const antibiograms = [...org.antibiograms];
      antibiograms[abxIndex] = { ...antibiograms[abxIndex], [field]: value };
      org.antibiograms = antibiograms;
      organisms[orgIndex] = org;
      updated.organisms = organisms;
      return updated;
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center bg-gray-50 p-4 rounded-lg border border-gray-200">
        <div>
          <h4 className="font-bold text-gray-900">Culture Status</h4>
          <select 
            value={localCulture.status}
            onChange={(e) => setLocalCulture({...localCulture, status: e.target.value})}
            disabled={disabled}
            className="mt-1 block w-48 rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm"
          >
            <option value="PENDING">Pending (Incubating)</option>
            <option value="NO_GROWTH">No Growth after 48h</option>
            <option value="MIXED_FLORA">Mixed Flora</option>
            <option value="POSITIVE">Positive (Significant Growth)</option>
          </select>
        </div>
        <Button onClick={handleAddOrganism} disabled={disabled || localCulture.status !== 'POSITIVE'}>
          + Add Organism
        </Button>
      </div>

      {localCulture.organisms.map((org, orgIdx) => (
        <div key={orgIdx} className="border border-gray-200 rounded-lg overflow-hidden">
          <div className="bg-blue-50 px-4 py-3 border-b border-gray-200 flex justify-between">
            <div className="flex gap-4">
              <div>
                <label className="block text-xs font-medium text-gray-500 uppercase">Isolate</label>
                <input 
                  type="text" 
                  value={org.organism_name}
                  onChange={(e) => {
                    const newOrg = [...localCulture.organisms];
                    newOrg[orgIdx].organism_name = e.target.value;
                    setLocalCulture({...localCulture, organisms: newOrg});
                  }}
                  className="mt-1 block w-64 border-gray-300 rounded-md shadow-sm sm:text-sm"
                  disabled={disabled}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 uppercase">Colony Count</label>
                <input 
                  type="text" 
                  value={org.colony_count}
                  onChange={(e) => {
                    const newOrg = [...localCulture.organisms];
                    newOrg[orgIdx].colony_count = e.target.value;
                    setLocalCulture({...localCulture, organisms: newOrg});
                  }}
                  className="mt-1 block w-32 border-gray-300 rounded-md shadow-sm sm:text-sm"
                  disabled={disabled}
                />
              </div>
            </div>
          </div>
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Antimicrobial Agent</th>
                <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">MIC (µg/mL)</th>
                <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Interpretation (S/I/R)</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {org.antibiograms.map((abx, abxIdx) => (
                <tr key={abxIdx}>
                  <td className="px-6 py-2 whitespace-nowrap text-sm font-medium text-gray-900">
                    {abx.antibiotic_name}
                  </td>
                  <td className="px-6 py-2 whitespace-nowrap text-sm text-gray-500">
                    <input 
                      type="text" 
                      value={abx.mic}
                      onChange={(e) => updateAntibiogram(orgIdx, abxIdx, 'mic', e.target.value)}
                      className="block w-20 border-gray-300 rounded-md shadow-sm sm:text-sm text-center"
                      disabled={disabled}
                    />
                  </td>
                  <td className="px-6 py-2 whitespace-nowrap text-sm text-gray-500">
                    <select
                      value={abx.susceptibility}
                      onChange={(e) => updateAntibiogram(orgIdx, abxIdx, 'susceptibility', e.target.value)}
                      className="block w-24 border-gray-300 rounded-md shadow-sm sm:text-sm font-bold"
                      disabled={disabled}
                    >
                      <option value="S" className="text-green-600">S (Susceptible)</option>
                      <option value="I" className="text-yellow-600">I (Intermediate)</option>
                      <option value="R" className="text-red-600">R (Resistant)</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      <div className="flex justify-end pt-4">
        <Button onClick={() => onSave(localCulture)} disabled={disabled}>
          Save Culture Results
        </Button>
      </div>
    </div>
  );
};
