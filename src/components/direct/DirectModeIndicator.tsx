import '../common/common.css';

/** FR-106: persistent badge marking Direct Mode as the active topology. */
export function DirectModeIndicator() {
  return (
    <span className="direct-mode-indicator" title="Direct Mode: connected directly to the Keylime Verifier and Registrar (no webtool backend)">
      Direct Mode
    </span>
  );
}
