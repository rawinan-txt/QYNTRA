import type { SizingMode } from '../../api/types'
import type { BaseForm, FormErrors } from '../../lib/backtestForm'
import { Field, NumberInput, SectionTitle, Select } from './formControls'

const SIZING: { value: SizingMode; label: string }[] = [
  { value: 'fixed_lots', label: 'Fixed lots' },
  { value: 'risk_percent', label: 'Risk % of equity (needs SL)' },
  { value: 'percent_equity', label: '% of equity' },
]

interface Props {
  value: BaseForm
  errors: FormErrors
  onChange: (patch: Partial<BaseForm>) => void
}

/** Capital, sizing, costs and SL/TP inputs shared by the backtest and research forms. */
export function BaseFields({ value: f, errors, onChange }: Props) {
  const num = (key: keyof BaseForm & string, label: string, min?: number, max?: number, step?: number, placeholder?: string) => (
    <Field label={label} error={errors[key]}>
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
      <section className="flex flex-col gap-2">
        <SectionTitle>Capital &amp; sizing</SectionTitle>
        {num('capital', 'Initial capital (USD)', 100, 100_000_000, 100)}
        <Select
          label="Position sizing"
          value={f.sizingMode}
          onChange={(v) => onChange({ sizingMode: v as SizingMode })}
          options={SIZING}
        />
        {f.sizingMode === 'fixed_lots' && num('lots', 'Lots (1 lot = 100 oz)', 0.01, 100, 0.01)}
        {f.sizingMode === 'risk_percent' && num('riskPercent', 'Risk per trade (%)', 0.01, 100, 0.1)}
        {f.sizingMode === 'percent_equity' && num('percent', 'Equity per trade (%)', 1, 1000, 1)}
        {num('maxLeverage', 'Max leverage (x)', 1, 500, 1)}
      </section>

      <section className="flex flex-col gap-2">
        <SectionTitle>Costs (USD)</SectionTitle>
        <div className="grid grid-cols-3 gap-2">
          {num('spread', 'Spread /oz', 0, 50, 0.05)}
          {num('slippage', 'Slippage /oz', 0, 50, 0.05)}
          {num('commission', 'Comm. /lot', 0, 1000, 0.5)}
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <SectionTitle>Risk (optional, USD/oz from entry)</SectionTitle>
        <div className="grid grid-cols-2 gap-2">
          {num('stopLoss', 'Stop loss', 0, undefined, 1, 'none')}
          {num('takeProfit', 'Take profit', 0, undefined, 1, 'none')}
        </div>
      </section>
    </>
  )
}
