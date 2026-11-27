import React from 'react';

export interface TopQFractionInputProps {
  value: string;
  onChange: (next: string) => void;
  invalid?: boolean;
  compact?: boolean;
  title?: string;
  /** An "N/D" value this field falls back to, shown greyed while the boxes are empty. */
  inherited?: string;
  /** Show the inherited value as real (muted) text until the field is focused. */
  showInherited?: boolean;
  /** Fixed denominator (Total). Given, the box is read-only and only the numerator is editable. */
  lockedTotal?: string;
}

/**
 * Top N / Total entry as two number boxes either side of a fixed "/", the same
 * shape as the Max Questions / Max Images pair.
 *
 * The separator is part of the layout rather than the text, so it is always on
 * screen and can never be typed, deleted or pasted over. Each box takes at most
 * 2 digits and filling the numerator jumps to the denominator, so the whole
 * value is entered without ever pressing "/" or Tab.
 *
 * It still emits the existing "N/D" string, so storage, validation and the API
 * payload are unchanged - only the way the value is typed differs.
 */
export const TopQFractionInput: React.FC<TopQFractionInputProps> = ({ value, onChange, invalid = false, compact = false, title, inherited, showInherited = false, lockedTotal }) => {
  const denominatorRef = React.useRef<HTMLInputElement>(null);
  const [focused, setFocused] = React.useState(false);
  const [numerator = '', denominator = ''] = String(value ?? '').split('/');
  const [inheritedNumerator = '', inheritedDenominator = ''] = String(inherited ?? '').split('/');
  // Nothing entered and not being edited: display what the subject inherits.
  // Once the user has cleared a box ("/8") the field stays empty and red, exactly
  // like the global field, instead of the inherited value reappearing in it.
  const hasNoEntry = String(value ?? '').trim() === '';
  const isShowingInherited = showInherited && !focused && hasNoEntry;
  const shownNumerator = isShowingInherited ? inheritedNumerator : numerator;
  const shownDenominator = lockedTotal ?? (isShowingInherited ? inheritedDenominator : denominator);
  const shownPlaceholder = hasNoEntry ? inherited : '';
  const [placeholderNumerator = '', placeholderDenominator = ''] = String(shownPlaceholder ?? '').split('/');

  const digitsOnly = (raw: string) => raw.replace(/\D/g, '').slice(0, 2);
  // With a fixed total, every edit keeps that denominator whatever the box holds.
  const emit = (num: string, den: string) => onChange(`${num}/${lockedTotal ?? den}`);

  const boxSize = compact ? 'w-6 text-xs' : 'w-9 text-sm';
  // One colour for the value whether it is typed or inherited, so the subject grid
  // matches the global field; the card's caption and highlight already tell an
  // inherited value from an override.
  const textTone = invalid ? 'text-red-600' : 'text-blue-700';
  // While a subject card is being edited its boxes are empty and the global value
  // shows as the placeholder; keep it in the value's colour so the card looks the
  // same as the global field instead of turning grey.
  const placeholderTone = invalid ? 'placeholder:font-bold placeholder:text-red-300' : 'placeholder:font-bold placeholder:text-blue-700';
  const shell = invalid
    ? 'border-red-400 bg-red-50'
    : 'border-blue-200 bg-white';

  return (
    <div className={`inline-flex items-center justify-center gap-0.5 rounded-md border px-1.5 py-1 transition-colors ${shell}`}>
      <input
        type="text"
        inputMode="numeric"
        value={shownNumerator}
        placeholder={placeholderNumerator}
        aria-label="Top N"
        title={title}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => {
          const next = digitsOnly(e.target.value);
          emit(next, denominator);
          // Two digits fills the numerator, so move on without a manual Tab.
          if (!lockedTotal && next.length === 2) denominatorRef.current?.focus();
        }}
        className={`${boxSize} ${textTone} bg-transparent text-center font-bold outline-none border-0 p-0 ${placeholderTone}`}
      />
      <span className={`font-bold ${invalid ? 'text-red-400' : 'text-gray-400'}`}>/</span>
      <input
        ref={denominatorRef}
        type="text"
        inputMode="numeric"
        value={shownDenominator}
        placeholder={placeholderDenominator}
        aria-label="Total"
        title={lockedTotal ? `Total is set by Max Questions (${lockedTotal})` : title}
        readOnly={!!lockedTotal}
        tabIndex={lockedTotal ? -1 : undefined}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => { if (lockedTotal) return; emit(numerator, digitsOnly(e.target.value)); }}
        className={`${boxSize} ${lockedTotal ? 'text-gray-500 cursor-not-allowed' : textTone} bg-transparent text-center font-bold outline-none border-0 p-0 ${placeholderTone}`}
      />
    </div>
  );
};
