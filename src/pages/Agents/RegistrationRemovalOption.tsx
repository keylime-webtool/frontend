interface RegistrationRemovalOptionProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export const REGISTRATION_REMOVAL_LABEL = 'Also delete Registrar registration';

/**
 * FR-109: explanatory text required next to the checkbox. A removed
 * registration is not a no-op — the agent must re-register before it
 * can be re-attested.
 */
export const REGISTRATION_REMOVAL_EXPLANATION =
  'A removed registration requires the agent to re-register with the Registrar before it can be re-attested.';

/**
 * FR-109: the optional chained Registrar registration removal offered in
 * every delete confirmation dialog. Callers keep the state so it is
 * NEVER pre-checked (upstream `keylime_tenant -c delete` default).
 */
export function RegistrationRemovalOption({ checked, onChange }: RegistrationRemovalOptionProps) {
  return (
    <div>
      <label
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: '8px',
          cursor: 'pointer',
          fontSize: '14px',
          color: 'var(--color-text)',
        }}
      >
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span>{REGISTRATION_REMOVAL_LABEL}</span>
      </label>
      <p
        style={{
          margin: '4px 0 0 24px',
          fontSize: '13px',
          color: 'var(--color-text-secondary)',
        }}
      >
        {REGISTRATION_REMOVAL_EXPLANATION}
      </p>
    </div>
  );
}
