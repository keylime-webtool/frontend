import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useInvalidateDirectQueries } from '@/api/direct/hooks';
import { verifierApi } from '@/api/direct/verifier';
import type { AgentEnrollmentPayload } from '@/api/direct/types';

interface AddAgentFormProps {
  onCancel: () => void;
  onAdded: () => void;
}

const FIELD_STYLE: React.CSSProperties = {
  padding: '8px 12px',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-sm)',
  fontSize: '13px',
  color: 'var(--color-text)',
  background: 'var(--color-surface)',
  width: '100%',
  boxSizing: 'border-box',
};

const LABEL_STYLE: React.CSSProperties = {
  display: 'block',
  fontSize: '12px',
  fontWeight: 600,
  color: 'var(--color-text-secondary)',
  margin: '10px 0 4px',
};

const ERROR_STYLE: React.CSSProperties = { color: 'var(--color-danger, #ea4335)', fontSize: '13px', marginTop: '10px' };

function optionalJson(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function optionalList(value: string): string[] | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.split(',').map((item) => item.trim()).filter(Boolean);
}

/**
 * FR-105: enrollment form for POST /v2.0/agents/{id} on the Verifier.
 * Fields mirror the upstream enrollment payload (verifier.rst); optional
 * fields are sent only when filled. Shown only in Direct Mode.
 */
export function AddAgentForm({ onCancel, onAdded }: AddAgentFormProps) {
  const [agentId, setAgentId] = useState('');
  const [cloudagentIp, setCloudagentIp] = useState('');
  const [cloudagentPort, setCloudagentPort] = useState('9002');
  const [akTpm, setAkTpm] = useState('');
  const [mtlsCert, setMtlsCert] = useState('');
  const [attestationSecret, setAttestationSecret] = useState('');
  const [revocationKey, setRevocationKey] = useState('');
  const [tpmPolicy, setTpmPolicy] = useState('');
  const [vtpmPolicy, setVtpmPolicy] = useState('');
  const [runtimePolicy, setRuntimePolicy] = useState('');
  const [mbRefstate, setMbRefstate] = useState('');
  const [imaSignVerificationKeys, setImaSignVerificationKeys] = useState('');
  const [metadata, setMetadata] = useState('');
  const [acceptTpmHashAlgs, setAcceptTpmHashAlgs] = useState('sha256, sha384, sha512');
  const [acceptTpmEncryptionAlgs, setAcceptTpmEncryptionAlgs] = useState('rsa, ecc');
  const [acceptTpmSigningAlgs, setAcceptTpmSigningAlgs] = useState('rsassa, ecschnorr');
  const [supportedVersion, setSupportedVersion] = useState('2.0');
  const [validationError, setValidationError] = useState('');

  const invalidateDirectQueries = useInvalidateDirectQueries();

  const addMutation = useMutation({
    mutationFn: (payload: AgentEnrollmentPayload & { agentId: string }) =>
      verifierApi.addAgent(payload.agentId, payload),
    onSuccess: () => {
      invalidateDirectQueries();
      onAdded();
    },
    onError: (error: unknown) => {
      setValidationError((error as Error).message || 'Adding the agent failed.');
    },
  });

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!agentId.trim() || !cloudagentIp.trim() || !cloudagentPort.trim() || !akTpm.trim() || !mtlsCert.trim()) {
      setValidationError('Agent ID, Cloud Agent IP/Port, AK TPM, and mTLS certificate are required.');
      return;
    }
    setValidationError('');
    addMutation.mutate({
      agentId: agentId.trim(),
      v: attestationSecret.trim(),
      cloudagent_ip: cloudagentIp.trim(),
      cloudagent_port: cloudagentPort.trim(),
      ak_tpm: akTpm.trim(),
      mtls_cert: mtlsCert.trim(),
      tpm_policy: optionalJson(tpmPolicy),
      vtpm_policy: optionalJson(vtpmPolicy),
      runtime_policy: optionalJson(runtimePolicy),
      mb_refstate: optionalJson(mbRefstate),
      ima_sign_verification_keys: optionalList(imaSignVerificationKeys),
      metadata: optionalJson(metadata),
      revocation_key: revocationKey.trim() || undefined,
      accept_tpm_hash_algs: optionalList(acceptTpmHashAlgs),
      accept_tpm_encryption_algs: optionalList(acceptTpmEncryptionAlgs),
      accept_tpm_signing_algs: optionalList(acceptTpmSigningAlgs),
      supported_version: supportedVersion.trim() || undefined,
    });
  };

  return (
    <div className="section" style={{ marginBottom: '24px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 className="section__title" style={{ margin: 0 }}>Add Agent (Direct Mode)</h2>
        <button type="button" onClick={onCancel} style={buttonStyle('var(--color-surface)', 'var(--color-text)')}>
          Close
        </button>
      </div>
      <p style={{ fontSize: '12px', color: 'var(--color-text-secondary)', marginTop: '8px' }}>
        Sends POST /v2.0/agents/{'{agent_id}'} directly to the Verifier with the enrollment payload. No dashboard
        audit trail or two-person rule applies in this mode (SR-032).
      </p>
      <form onSubmit={handleSubmit} aria-label="Add agent to Verifier">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0 16px' }}>
          <div>
            <label htmlFor="add-agent-id" style={LABEL_STYLE}>Agent UUID *</label>
            <input id="add-agent-id" style={FIELD_STYLE} value={agentId} onChange={(e) => setAgentId(e.target.value)} placeholder="D432FBB3-D2F1-4A97-9EF7-ABC123456789" />
          </div>
          <div>
            <label htmlFor="add-agent-ip" style={LABEL_STYLE}>Cloud Agent IP *</label>
            <input id="add-agent-ip" style={FIELD_STYLE} value={cloudagentIp} onChange={(e) => setCloudagentIp(e.target.value)} placeholder="127.0.0.1" />
          </div>
          <div>
            <label htmlFor="add-agent-port" style={LABEL_STYLE}>Cloud Agent Port *</label>
            <input id="add-agent-port" style={FIELD_STYLE} value={cloudagentPort} onChange={(e) => setCloudagentPort(e.target.value)} placeholder="9002" />
          </div>
          <div>
            <label htmlFor="add-agent-ak" style={LABEL_STYLE}>AK TPM (base64) *</label>
            <textarea id="add-agent-ak" rows={2} style={FIELD_STYLE} value={akTpm} onChange={(e) => setAkTpm(e.target.value)} />
          </div>
          <div>
            <label htmlFor="add-agent-mtls" style={LABEL_STYLE}>Agent mTLS certificate (PEM, base64) *</label>
            <textarea id="add-agent-mtls" rows={2} style={FIELD_STYLE} value={mtlsCert} onChange={(e) => setMtlsCert(e.target.value)} />
          </div>
          <div>
            <label htmlFor="add-agent-v" style={LABEL_STYLE}>Attestation secret (K, base64)</label>
            <textarea id="add-agent-v" rows={2} style={FIELD_STYLE} value={attestationSecret} onChange={(e) => setAttestationSecret(e.target.value)} />
          </div>
          <div>
            <label htmlFor="add-agent-revocation" style={LABEL_STYLE}>Revocation key (PEM)</label>
            <textarea id="add-agent-revocation" rows={2} style={FIELD_STYLE} value={revocationKey} onChange={(e) => setRevocationKey(e.target.value)} />
          </div>
          <div>
            <label htmlFor="add-agent-metadata" style={LABEL_STYLE}>Metadata (JSON)</label>
            <textarea id="add-agent-metadata" rows={2} style={FIELD_STYLE} value={metadata} onChange={(e) => setMetadata(e.target.value)} placeholder='{"location":"DC1"}' />
          </div>
          <div>
            <label htmlFor="add-agent-ima-keys" style={LABEL_STYLE}>IMA sign verification keys (comma-separated)</label>
            <input id="add-agent-ima-keys" style={FIELD_STYLE} value={imaSignVerificationKeys} onChange={(e) => setImaSignVerificationKeys(e.target.value)} />
          </div>
          <div>
            <label htmlFor="add-agent-tpm-policy" style={LABEL_STYLE}>TPM policy (JSON)</label>
            <textarea id="add-agent-tpm-policy" rows={2} style={FIELD_STYLE} value={tpmPolicy} onChange={(e) => setTpmPolicy(e.target.value)} />
          </div>
          <div>
            <label htmlFor="add-agent-vtpm-policy" style={LABEL_STYLE}>vTPM policy (JSON)</label>
            <textarea id="add-agent-vtpm-policy" rows={2} style={FIELD_STYLE} value={vtpmPolicy} onChange={(e) => setVtpmPolicy(e.target.value)} />
          </div>
          <div>
            <label htmlFor="add-agent-runtime-policy" style={LABEL_STYLE}>Runtime policy / IMA allowlist</label>
            <textarea id="add-agent-runtime-policy" rows={2} style={FIELD_STYLE} value={runtimePolicy} onChange={(e) => setRuntimePolicy(e.target.value)} />
          </div>
          <div>
            <label htmlFor="add-agent-mb-refstate" style={LABEL_STYLE}>Measured boot reference state (JSON)</label>
            <textarea id="add-agent-mb-refstate" rows={2} style={FIELD_STYLE} value={mbRefstate} onChange={(e) => setMbRefstate(e.target.value)} />
          </div>
          <div>
            <label htmlFor="add-agent-hash-algs" style={LABEL_STYLE}>Accept TPM hash algorithms</label>
            <input id="add-agent-hash-algs" style={FIELD_STYLE} value={acceptTpmHashAlgs} onChange={(e) => setAcceptTpmHashAlgs(e.target.value)} />
          </div>
          <div>
            <label htmlFor="add-agent-enc-algs" style={LABEL_STYLE}>Accept TPM encryption algorithms</label>
            <input id="add-agent-enc-algs" style={FIELD_STYLE} value={acceptTpmEncryptionAlgs} onChange={(e) => setAcceptTpmEncryptionAlgs(e.target.value)} />
          </div>
          <div>
            <label htmlFor="add-agent-sign-algs" style={LABEL_STYLE}>Accept TPM signing algorithms</label>
            <input id="add-agent-sign-algs" style={FIELD_STYLE} value={acceptTpmSigningAlgs} onChange={(e) => setAcceptTpmSigningAlgs(e.target.value)} />
          </div>
          <div>
            <label htmlFor="add-agent-supported-version" style={LABEL_STYLE}>Supported agent API version</label>
            <input id="add-agent-supported-version" style={FIELD_STYLE} value={supportedVersion} onChange={(e) => setSupportedVersion(e.target.value)} />
          </div>
        </div>
        {validationError && <div role="alert" style={ERROR_STYLE}>{validationError}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '16px' }}>
          <button type="submit" disabled={addMutation.isPending} style={buttonStyle('var(--color-primary)', 'white')}>
            {addMutation.isPending ? 'Adding...' : 'Add Agent to Verifier'}
          </button>
        </div>
      </form>
    </div>
  );
}

function buttonStyle(background: string, color: string): React.CSSProperties {
  return {
    padding: '8px 20px',
    fontSize: '14px',
    fontWeight: 500,
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius-sm)',
    background,
    color,
    cursor: 'pointer',
  };
}
