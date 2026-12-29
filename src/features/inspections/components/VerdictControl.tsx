import { useStore } from '../../../store';
import type { Inspection } from '../../../types';
import { chooseVerdict, scoreRolls } from '../inspectionCalculations';

export function VerdictControl({ inspection }: { inspection: Inspection }) {
  const user = useStore(state => state.currentUser);
  const update = useStore(state => state.updateInspection);
  if (user?.role !== 'INSPECTOR' || user.id !== inspection.inspectorId) return null;

  const automatic = scoreRolls(inspection.rolls);
  const active = inspection.verdictOverride ? (inspection.isPass ? 'Pass' : 'Fail') : 'Auto';
  const colors = { Auto: 'bg-blue-700', Pass: 'bg-green-700', Fail: 'bg-rose-700' };
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 print:hidden">
      <h3 className="text-sm font-bold text-gray-900">Inspection verdict</h3>
      <p className="mt-1 text-xs text-gray-600">
        The formula gives {automatic.isPass ? 'PASS' : 'FAIL'} at {automatic.pointsPer100Yds.toFixed(2)} points per 100 m&sup2;.
        {' '}Scores of 40 or less pass.
      </p>
      <div role="group" aria-label="Inspection verdict" className="mt-3 grid grid-cols-3 gap-2">
        {(['Auto', 'Pass', 'Fail'] as const).map(choice => (
          <button type="button" key={choice} aria-pressed={choice === active}
            className={'rounded-xl border py-3 text-xs font-bold ' + (choice === active
              ? colors[choice] + ' border-transparent text-white' : 'border-gray-200 text-gray-700')}
            onClick={() => {
              if (active === choice) return;
              void update(inspection.id, chooseVerdict(inspection, choice), { expected: inspection })
                .catch(() => alert('Could not save the verdict. Check the report and retry.'));
            }}>
            {choice}
          </button>
        ))}
      </div>
    </section>
  );
}
