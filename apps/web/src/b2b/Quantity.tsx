import { Minus, Plus } from 'lucide-react';
import { NumberField } from './CostPanel';
import { MAX_B2B_QUANTITY } from './limits';

/** how many: a button less, a button more, or typed */
export function Quantity({
  value,
  min,
  max = MAX_B2B_QUANTITY,
  label,
  onChange,
  testId,
}: {
  value: number;
  /** 0 = it can be taken out */
  min: 0 | 1;
  max?: number;
  label: string;
  onChange: (n: number) => void;
  testId?: string;
}) {
  return (
    <div className="b2b-qty" role="group" aria-label={`${label}: soni`}>
      <button
        type="button"
        aria-label={`${label}: bitta kam`}
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
      >
        <Minus className="mgr-icon" aria-hidden />
      </button>
      <NumberField
        value={value}
        min={1}
        max={max}
        onChange={(n) => onChange(Math.round(n))}
        label={`${label}: soni`}
        testId={testId}
      />
      <button
        type="button"
        aria-label={`${label}: bitta ko'p`}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
      >
        <Plus className="mgr-icon" aria-hidden />
      </button>
    </div>
  );
}
