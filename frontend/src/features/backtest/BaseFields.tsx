import type { SizingMode, TradeDirection } from '../../api/types'
import type { BaseForm, FormErrors } from '../../lib/backtestForm'
import { Field, NumberInput, SectionTitle, Select } from './formControls'

const SIZING: { value: SizingMode; label: string }[] = [
  { value: 'fixed_lots', label: 'Fixed lots' },
  { value: 'risk_percent', label: 'Risk % of equity (needs a stop loss)' },
  { value: 'percent_equity', label: '% of equity' },
]

export const DIRECTIONS: { value: TradeDirection; label: string }[] = [
  { value: 'both', label: 'Long & short' },
  { value: 'long_only', label: 'Long only' },
  { value: 'short_only', label: 'Short only' },
]

interface Props {
  value: BaseForm
  errors: FormErrors
  onChange: (patch: Partial<BaseForm>) => void
  /** Show the direction select (the research form places it in its own setup section). */
  showDirection?: boolean
}

/** Direction, capital, sizing, costs and SL/TP inputs shared by the backtest and research forms (the Advanced group). */
export function BaseFields({ value: f, errors, onChange, showDirection = false }: Props) {
  const num = (key: keyof BaseForm & string, label: string, min?: number, max?: number, step?: number, placeholder?: string, hint?: string) => (
    <Field label={label} error={errors[key]} hint={hint}>
      <NumberInput
        name={key}
        value={f[key]}
        onChange={(v) => onChange({ [key]: v })}
        min={min}
        max={max}
        step={step}
        placeholder={placeholder}
        invalid={!!errors[key]}
      />
    </Field>
  )
  return (
    <>
      <div className="flex flex-col gap-2">
        <SectionTitle>Capital &amp; sizing</SectionTitle>
        {showDirection && (
          <Select
            label="Direction"
            value={f.direction}
            onChange={(v) => onChange({ direction: v as TradeDirection })}
            options={DIRECTIONS}
          />
        )}
        {num('capital', 'Initial capital (USD)', 100, 100_000_000, 100)}
        <Select
          label="Position sizing"
          value={f.sizingMode}
          onChange={(v) => onChange({ sizingMode: v as SizingMode })}
          options={SIZING}
        />
        {f.sizingMode === 'fixed_lots' && num('lots', 'Lots', 0.01, 100, 0.01, undefined, '1 lot = 100 oz')}
        {f.sizingMode === 'risk_percent' && num('riskPercent', 'Risk per trade (%)', 0.01, 100, 0.1)}
        {f.sizingMode === 'percent_equity' && num('percent', 'Equity per trade (%)', 1, 1000, 1)}
        {num('maxLeverage', 'Max leverage (x)', 1, 500, 1)}
      </div>

      <div className="flex flex-col gap-2">
        <SectionTitle>Costs (USD)</SectionTitle>
        <div className="grid grid-cols-3 gap-2">
          {num('spread', 'Spread /oz', 0, 50, 0.05)}
          {num('slippage', 'Slippage /oz', 0, 50, 0.05)}
          {num('commission', 'Comm. /lot', 0, 1000, 0.5)}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <SectionTitle>Risk exits (optional)</SectionTitle>
        <div className="grid grid-cols-2 gap-2">
          {num('stopLoss', 'Stop loss', 0, undefined, 1, 'none')}
          {num('takeProfit', 'Take profit', 0, undefined, 1, 'none')}
        </div>
        <p className="text-[11px] leading-4 text-faint">Distance in USD per oz from the entry price. Leave empty for none.</p>
      </div>
    </>
  )
}
