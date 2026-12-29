import { VerdictControl } from './VerdictControl';
import {
  FileBarChart
} from 'lucide-react';
import { cn } from '../../../utils/classNames';
import type { InspectionWorkflow } from '../useInspectionWorkflow';

export function InspectionHeader({ inspection, navigate }: Pick<InspectionWorkflow, 'inspection' | 'navigate'>) {
  return (
    <div className="bg-white p-6 rounded-[2rem] border border-gray-100 shadow-sm space-y-6">
      <div className="flex justify-between items-start">
        <div>
          <h2 className="text-2xl font-black text-gray-900 tracking-tighter uppercase leading-none mb-1">
            {inspection.customerName}
          </h2>

          <div className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
            PO: {inspection.orderNumber} • {inspection.fabricType}
          </div>
        </div>

        <button
          aria-label="Preview report"
          title="Preview report"
          onClick={() => navigate(`/reports/${inspection.id}`, { state: { from: `/inspection/${inspection.id}` } })}
          className="p-3 bg-gray-50 rounded-2xl text-gray-400 hover:text-blue-600 active:scale-95 transition-all"
        >
          <FileBarChart size={20} />
        </button>
      </div>

      <div
        className={cn(
          'p-6 rounded-[2rem] flex items-center justify-between border-2 transition-all',
          inspection.isPass
            ? 'bg-green-50 border-green-200 text-green-700'
            : 'bg-rose-50 border-rose-200 text-rose-700'
        )}
      >
        <div>
          <div className="text-3xl font-black tracking-tighter leading-none mb-1">
            {inspection.pointsPer100Yds.toFixed(2)}
          </div>

          <div className="text-[9px] font-black uppercase tracking-widest opacity-60">
            PTS / 100 m&sup2;
          </div>
        </div>

        <div className="px-5 py-2 bg-white rounded-full font-black text-xs uppercase tracking-widest shadow-sm">
          {inspection.isPass ? 'PASS' : 'FAIL'}
        </div>
      </div>

      <VerdictControl inspection={inspection} />
    </div>
  );
}
