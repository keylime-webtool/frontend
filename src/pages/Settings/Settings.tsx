import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { useVisualizationStore, DATE_FORMATS, type DateFormat, type TimeFormat } from '@/store/visualizationStore';
import { useConnectionModeStore } from '@/store/connectionModeStore';
import { settingsApi } from '@/api/settings';
import { getBackendUrl, setBackendUrl } from '@/api/client';
import { ENV_DEFAULTS, detectEnvMode, type EnvMode } from '@/utils/envMode';
import type { KeylimeSettings, CertificateSettings } from '@/api/settings';
import { TIME_RANGES } from '@/types';

const COMPLIANCE_FRAMEWORKS = [
  'NIST SP 800-155/193',
  'PCI DSS 4.0',
  'SOC 2 Type II',
  'FedRAMP',
  'CIS Controls v8',
];

const REFRESH_INTERVALS = [10, 15, 30, 60, 120];
const PAGE_SIZES = [10, 25, 50, 100];

/** FR-102: the environment segmented control offers Mock | Production | Direct. */
type PendingEnvironmentMode = EnvMode | 'direct';

// Intl.supportedValuesOf is available in all modern browsers but not yet
// in older TypeScript lib definitions, so we cast to access it.
const TIMEZONES: string[] =
  typeof (Intl as Record<string, unknown>).supportedValuesOf === 'function'
    ? (Intl as unknown as { supportedValuesOf: (key: string) => string[] }).supportedValuesOf('timeZone')
    : ['UTC'];

const settingRowStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '14px 0',
  borderBottom: '1px solid var(--color-border)',
};

const settingLabelStyle: React.CSSProperties = {
  fontSize: '14px',
  fontWeight: 500,
};

const settingDescStyle: React.CSSProperties = {
  fontSize: '12px',
  color: 'var(--color-text-secondary)',
  marginTop: '2px',
};

const selectStyle: React.CSSProperties = {
  padding: '6px 12px',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-sm)',
  fontSize: '14px',
  background: 'var(--color-surface)',
  color: 'var(--color-text)',
};

export function Settings() {
  const { user, isAdmin } = useAuth();
  const [activeSection, setActiveSection] = useState('keylime');
  const viz = useVisualizationStore();
  const queryClient = useQueryClient();
  const connectionMode = useConnectionModeStore();
  const directModeActive = connectionMode.mode === 'direct';

  const { data: keylimeSettings } = useQuery({
    queryKey: ['settings', 'keylime'],
    queryFn: () => settingsApi.getKeylime(),
    select: (res) => res.data as unknown as KeylimeSettings,
    // FR-103: no backend settings request while Direct Mode is active.
    enabled: !directModeActive,
  });

  const { data: certSettings } = useQuery({
    queryKey: ['settings', 'certificates'],
    queryFn: () => settingsApi.getCertificates(),
    select: (res) => res.data as unknown as CertificateSettings,
    enabled: !directModeActive,
  });

  const [envMode, setEnvMode] = useState<PendingEnvironmentMode>(
    directModeActive ? 'direct' : 'production',
  );
  const [envModeDetected, setEnvModeDetected] = useState(false);

  const [backendUrlInitial] = useState(() => getBackendUrl());
  const [backendUrlField, setBackendUrlField] = useState(backendUrlInitial);

  const [verifierUrl, setVerifierUrl] = useState('');
  const [registrarUrl, setRegistrarUrl] = useState('');
  const [formLoaded, setFormLoaded] = useState(false);

  // Direct Mode URL fields — persisted browser-side, production-only defaults (SR-032).
  const [directVerifierUrl, setDirectVerifierUrl] = useState(
    () => connectionMode.verifierUrl || ENV_DEFAULTS.production.verifier,
  );
  const [directRegistrarUrl, setDirectRegistrarUrl] = useState(
    () => connectionMode.registrarUrl || ENV_DEFAULTS.production.registrar,
  );

  // Populate form fields once settings are loaded
  if (keylimeSettings && !formLoaded) {
    setVerifierUrl(keylimeSettings.verifier_url);
    setRegistrarUrl(keylimeSettings.registrar_url);
    setFormLoaded(true);
  }

  // Auto-detect environment mode once all three URLs are available
  if (formLoaded && !envModeDetected) {
    setEnvMode(detectEnvMode(backendUrlField, verifierUrl, registrarUrl));
    setEnvModeDetected(true);
  }

  const handleEnvModeSwitch = (mode: PendingEnvironmentMode) => {
    setEnvMode(mode);
    if (mode === 'direct') {
      // FR-102: Direct is not a URL-preset switch — no mock defaults, no field population.
      return;
    }
    const defaults = ENV_DEFAULTS[mode];
    setBackendUrlField(defaults.backend);
    setVerifierUrl(defaults.verifier);
    setRegistrarUrl(defaults.registrar);
  };

  const [certPath, setCertPath] = useState('');
  const [keyPath, setKeyPath] = useState('');
  const [caCertPath, setCaCertPath] = useState('');
  const [certFormLoaded, setCertFormLoaded] = useState(false);
  const [certMode, setCertMode] = useState<'directory' | 'manual'>('directory');
  const [certDir, setCertDir] = useState('/var/lib/keylime/cv_ca');

  if (certSettings && !certFormLoaded) {
    setCertPath(certSettings.cert_path ?? '');
    setKeyPath(certSettings.key_path ?? '');
    setCaCertPath(certSettings.ca_cert_path ?? '');
    // Auto-detect mode: if all three paths share a common directory with standard names, use directory mode
    const ca = certSettings.ca_cert_path ?? '';
    const cert = certSettings.cert_path ?? '';
    const key = certSettings.key_path ?? '';
    if (ca && cert && key) {
      const caDir = ca.replace(/\/cacert\.crt$/, '');
      const certDirGuess = cert.replace(/\/client-cert\.crt$/, '');
      const keyDirGuess = key.replace(/\/client-private\.pem$/, '');
      if (caDir === certDirGuess && caDir === keyDirGuess && caDir !== ca) {
        setCertDir(caDir);
        setCertMode('directory');
      } else {
        setCertMode('manual');
      }
    }
    setCertFormLoaded(true);
  }

  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  const updateMutation = useMutation({
    mutationFn: (settings: KeylimeSettings) => settingsApi.updateKeylime(settings),
    onMutate: () => setSaveStatus('saving'),
    onSuccess: () => {
      setSaveStatus('saved');
      queryClient.invalidateQueries({ queryKey: ['settings', 'keylime'] });
      queryClient.invalidateQueries({ queryKey: ['integrations'] });
      setTimeout(() => setSaveStatus('idle'), 3000);
    },
    onError: () => {
      setSaveStatus('error');
      setTimeout(() => setSaveStatus('idle'), 3000);
    },
  });

  // Detect whether any connection URL has changed from its saved value
  const backendUrlChanged = backendUrlField.trim() !== backendUrlInitial;
  const verifierUrlChanged = formLoaded && verifierUrl.trim() !== (keylimeSettings?.verifier_url ?? '');
  const registrarUrlChanged = formLoaded && registrarUrl.trim() !== (keylimeSettings?.registrar_url ?? '');

  const switchingIntoDirect = envMode === 'direct' && !directModeActive;
  const directUrlsChanged = envMode === 'direct'
    && (directVerifierUrl.trim() !== connectionMode.verifierUrl
      || directRegistrarUrl.trim() !== connectionMode.registrarUrl);
  const leavingDirect = directModeActive && envMode !== 'direct';
  const directUrlsValid = directVerifierUrl.trim().length > 0 && directRegistrarUrl.trim().length > 0;

  const connectionHasChanges = directModeActive
    ? leavingDirect || (envMode === 'direct' && directUrlsChanged && directUrlsValid)
    : backendUrlChanged || verifierUrlChanged || registrarUrlChanged || (switchingIntoDirect && directUrlsValid);

  const handleApplyConnection = async () => {
    // FR-102/FR-103: Direct applies browser-side and never touches the
    // backend settings API.
    if (envMode === 'direct') {
      connectionMode.applyDirectMode(directVerifierUrl, directRegistrarUrl);
      window.location.reload();
      return;
    }
    if (directModeActive) {
      connectionMode.applyBackendMode(envMode);
    }
    // Save Backend URL (stored in browser) if changed
    if (backendUrlChanged) {
      setBackendUrl(backendUrlField.trim());
    }
    // Save Verifier + Registrar to backend API, then reload
    if (verifierUrlChanged || registrarUrlChanged) {
      updateMutation.mutate(
        { verifier_url: verifierUrl.trim(), registrar_url: registrarUrl.trim(), seed_mock_data: envMode === 'mock' },
        { onSuccess: () => window.location.reload() },
      );
    } else {
      // Only backend URL changed — reload immediately
      window.location.reload();
    }
  };

  const [certSaveStatus, setCertSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [certErrorMsg, setCertErrorMsg] = useState('');

  const certMutation = useMutation({
    mutationFn: (settings: CertificateSettings) => settingsApi.updateCertificates(settings),
    onMutate: () => { setCertSaveStatus('saving'); setCertErrorMsg(''); },
    onSuccess: () => {
      setCertSaveStatus('saved');
      setCertFormLoaded(false); // reload saved values
      queryClient.invalidateQueries({ queryKey: ['settings', 'certificates'] });
      queryClient.invalidateQueries({ queryKey: ['integrations'] });
      setTimeout(() => setCertSaveStatus('idle'), 3000);
    },
    onError: (err: unknown) => {
      setCertSaveStatus('error');
      const axiosErr = err as { response?: { data?: { error?: { code?: string; message?: string } | string; message?: string } } };
      const errField = axiosErr?.response?.data?.error;
      const msg = typeof errField === 'object' ? errField?.message : errField;
      setCertErrorMsg(
        msg
        || axiosErr?.response?.data?.message
        || 'Failed to apply certificate settings',
      );
      setTimeout(() => setCertSaveStatus('idle'), 5000);
    },
  });

  // Determine whether current form values differ from saved settings
  const savedCa = certSettings?.ca_cert_path ?? null;
  const savedCert = certSettings?.cert_path ?? null;
  const savedKey = certSettings?.key_path ?? null;

  const certHasChanges = (() => {
    if (certMode === 'directory') {
      const dir = certDir.trim().replace(/\/+$/, '');
      if (!dir) return savedCa !== null || savedCert !== null || savedKey !== null;
      return `${dir}/cacert.crt` !== savedCa
        || `${dir}/client-cert.crt` !== savedCert
        || `${dir}/client-private.pem` !== savedKey;
    }
    return (certPath.trim() || null) !== savedCert
      || (keyPath.trim() || null) !== savedKey
      || (caCertPath.trim() || null) !== savedCa;
  })();

  const handleSaveCertificates = () => {
    if (certMode === 'directory') {
      const dir = certDir.trim().replace(/\/+$/, '');
      if (!dir) {
        certMutation.mutate({ cert_path: null, key_path: null, ca_cert_path: null });
      } else {
        certMutation.mutate({
          ca_cert_path: `${dir}/cacert.crt`,
          cert_path: `${dir}/client-cert.crt`,
          key_path: `${dir}/client-private.pem`,
        });
      }
    } else {
      certMutation.mutate({
        cert_path: certPath.trim() || null,
        key_path: keyPath.trim() || null,
        ca_cert_path: caCertPath.trim() || null,
      });
    }
  };

  const sections = [
    { key: 'keylime', label: 'Keylime Connection' },
    { key: 'certificates', label: 'Keylime Certificates' },
    { key: 'visualization', label: 'Visualization' },
    { key: 'compliance', label: 'Compliance Reports' },
    { key: 'alerts', label: 'Alert Thresholds' },
    { key: 'integrations', label: 'External Integrations' },
    { key: 'general', label: 'General Settings' },
  ];

  return (
    <div>
      <div className="page-header">
        <h1 className="page-header__title">Settings</h1>
        <p className="page-header__subtitle">Configuration, compliance reports, and system preferences</p>
      </div>

      <div style={{ display: 'flex', gap: '24px' }}>
        <div style={{ width: '200px', flexShrink: 0 }}>
          <nav aria-label="Settings sections">
            {sections.map((sec) => (
              <button
                key={sec.key}
                onClick={() => setActiveSection(sec.key)}
                style={{
                  display: 'block',
                  width: '100%',
                  textAlign: 'left',
                  padding: '10px 16px',
                  border: 'none',
                  background: activeSection === sec.key ? 'var(--color-bg)' : 'transparent',
                  color: activeSection === sec.key ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                  fontWeight: activeSection === sec.key ? 600 : 400,
                  fontSize: '14px',
                  borderRadius: 'var(--radius-sm)',
                  marginBottom: '4px',
                }}
              >
                {sec.label}
              </button>
            ))}
          </nav>
        </div>

        <div style={{ flex: 1 }}>
          {activeSection === 'keylime' && (
            <div className="section">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <h2 className="section__title" style={{ margin: 0 }}>Keylime Connection</h2>
                <div style={{
                  display: 'inline-flex',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-sm)',
                  overflow: 'hidden',
                }}>
                  {(['mock', 'production', 'direct'] as const).map((mode, index) => (
                    <button
                      key={mode}
                      onClick={() => handleEnvModeSwitch(mode)}
                      aria-pressed={envMode === mode}
                      style={{
                        padding: '5px 14px',
                        fontSize: '12px',
                        fontWeight: envMode === mode ? 600 : 400,
                        border: 'none',
                        borderLeft: index > 0 ? '1px solid var(--color-border)' : 'none',
                        background: envMode === mode ? 'var(--color-primary)' : 'var(--color-surface)',
                        color: envMode === mode ? 'white' : 'var(--color-text-secondary)',
                        cursor: 'pointer',
                      }}
                    >
                      {mode === 'direct' ? 'Direct' : mode === 'production' ? 'Production' : 'Mock'}
                    </button>
                  ))}
                </div>
              </div>
              {envMode === 'direct' && (
                <div style={{
                  padding: '8px 12px',
                  marginBottom: '8px',
                  fontSize: '12px',
                  color: 'var(--color-text-secondary)',
                  background: 'var(--color-bg)',
                  borderRadius: 'var(--radius-sm)',
                }}>
                  Direct Mode connects this browser directly to the Keylime Verifier and Registrar
                  REST APIs — no webtool backend is deployed or contacted. Configuration persists
                  browser-side only, and access is governed by Keylime's client-certificate
                  authorization (SR-032). Switching to or from Direct takes effect only after Apply.
                </div>
              )}
              <div>
                {envMode !== 'direct' && (
                <div style={settingRowStyle}>
                  <div style={{ flex: 1 }}>
                    <div style={settingLabelStyle}>Backend URL</div>
                    <div style={settingDescStyle}>Base URL of the Keylime Webtool Backend API</div>
                  </div>
                  <input
                    type="text"
                    value={backendUrlField}
                    onChange={(e) => setBackendUrlField(e.target.value)}
                    placeholder="http://localhost:8080"
                    style={{ ...selectStyle, width: '260px' }}
                    aria-label="Backend URL"
                  />
                </div>
                )}

                <div style={settingRowStyle}>
                  <div style={{ flex: 1 }}>
                    <div style={settingLabelStyle}>Verifier URL</div>
                    <div style={settingDescStyle}>
                      {envMode === 'direct'
                        ? 'Base URL of the Keylime Verifier API (stored in this browser)'
                        : 'Base URL of the Keylime Verifier API'}
                    </div>
                  </div>
                  <input
                    type="text"
                    value={envMode === 'direct' ? directVerifierUrl : verifierUrl}
                    onChange={(e) => (envMode === 'direct'
                      ? setDirectVerifierUrl(e.target.value)
                      : setVerifierUrl(e.target.value))}
                    placeholder="https://localhost:8881"
                    style={{ ...selectStyle, width: '260px' }}
                    aria-label="Verifier URL"
                  />
                </div>
                {(envMode === 'direct' ? directVerifierUrl : verifierUrl).trim().startsWith('http://') && (
                  <div style={{
                    padding: '8px 12px',
                    marginTop: '-8px',
                    marginBottom: '4px',
                    fontSize: '12px',
                    color: 'var(--color-warning, #e8a317)',
                    background: 'var(--color-warning-bg, rgba(232,163,23,0.08))',
                    borderRadius: 'var(--radius-sm)',
                  }}>
                    Note: The Keylime Verifier typically requires HTTPS. HTTP may only work with mock/development instances.
                  </div>
                )}

                <div style={settingRowStyle}>
                  <div style={{ flex: 1 }}>
                    <div style={settingLabelStyle}>Registrar URL</div>
                    <div style={settingDescStyle}>
                      {envMode === 'direct'
                        ? 'Base URL of the Keylime Registrar API (stored in this browser)'
                        : 'Base URL of the Keylime Registrar API'}
                    </div>
                  </div>
                  <input
                    type="text"
                    value={envMode === 'direct' ? directRegistrarUrl : registrarUrl}
                    onChange={(e) => (envMode === 'direct'
                      ? setDirectRegistrarUrl(e.target.value)
                      : setRegistrarUrl(e.target.value))}
                    placeholder="https://localhost:8891"
                    style={{ ...selectStyle, width: '260px' }}
                    aria-label="Registrar URL"
                  />
                </div>
                {(envMode === 'direct' ? directRegistrarUrl : registrarUrl).trim().startsWith('http://') && (
                  <div style={{
                    padding: '8px 12px',
                    marginTop: '-8px',
                    marginBottom: '4px',
                    fontSize: '12px',
                    color: 'var(--color-warning, #e8a317)',
                    background: 'var(--color-warning-bg, rgba(232,163,23,0.08))',
                    borderRadius: 'var(--radius-sm)',
                  }}>
                    Note: The Keylime Registrar typically requires HTTPS. HTTP may only work with mock/development instances.
                  </div>
                )}

                <div style={{ ...settingRowStyle, borderBottom: 'none', justifyContent: 'flex-end', gap: '12px' }}>
                  {saveStatus === 'saved' && (
                    <span style={{ color: 'var(--color-success, #34a853)', fontSize: '14px' }}>
                      Settings applied
                    </span>
                  )}
                  {saveStatus === 'error' && (
                    <span style={{ color: 'var(--color-danger, #ea4335)', fontSize: '14px' }}>
                      Failed to apply settings
                    </span>
                  )}
                  <button
                    onClick={handleApplyConnection}
                    disabled={!connectionHasChanges || saveStatus === 'saving'}
                    style={{
                      padding: '8px 24px',
                      fontSize: '14px',
                      fontWeight: 500,
                      border: 'none',
                      borderRadius: 'var(--radius-sm)',
                      background: connectionHasChanges ? 'var(--color-primary)' : 'var(--color-border)',
                      color: connectionHasChanges ? 'white' : 'var(--color-text-secondary)',
                      cursor: connectionHasChanges && saveStatus !== 'saving' ? 'pointer' : 'default',
                    }}
                  >
                    {saveStatus === 'saving' ? 'Applying...' : 'Apply Changes'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeSection === 'certificates' && (directModeActive || envMode === 'direct') && (
            <div className="section">
              <h2 className="section__title">Keylime Certificates</h2>
              <p style={{ fontSize: '14px', color: 'var(--color-text)', marginBottom: '8px' }}>
                Backend certificate management (FR-073) is not used in Direct Mode.
              </p>
              <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '8px' }}>
                Your browser talks to the Keylime Verifier and Registrar over mutual TLS, presenting
                the Verifier client certificate imported into your browser or operating-system
                certificate store. The webtool never asks for, uploads, or stores the private key (FR-107, SR-032).
              </p>
              <div className="cert-guidance" role="note" aria-label="Client certificate import guidance">
                If requests to the Verifier or Registrar fail with a certificate error: import the
                client certificate (with its private key) into your browser or OS keystore, then
                reload — your browser will offer it automatically when Keylime requests it.
              </div>
            </div>
          )}

          {activeSection === 'certificates' && !directModeActive && envMode !== 'direct' && (
            <div className="section">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 className="section__title" style={{ margin: 0 }}>Keylime Certificates</h2>
                <div style={{
                  display: 'inline-flex',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-sm)',
                  overflow: 'hidden',
                }}>
                  <button
                    onClick={() => setCertMode('directory')}
                    style={{
                      padding: '5px 14px',
                      fontSize: '12px',
                      fontWeight: certMode === 'directory' ? 600 : 400,
                      border: 'none',
                      background: certMode === 'directory' ? 'var(--color-primary)' : 'var(--color-surface)',
                      color: certMode === 'directory' ? 'white' : 'var(--color-text-secondary)',
                      cursor: 'pointer',
                    }}
                  >
                    By directory
                  </button>
                  <button
                    onClick={() => setCertMode('manual')}
                    style={{
                      padding: '5px 14px',
                      fontSize: '12px',
                      fontWeight: certMode === 'manual' ? 600 : 400,
                      border: 'none',
                      borderLeft: '1px solid var(--color-border)',
                      background: certMode === 'manual' ? 'var(--color-primary)' : 'var(--color-surface)',
                      color: certMode === 'manual' ? 'white' : 'var(--color-text-secondary)',
                      cursor: 'pointer',
                    }}
                  >
                    Manually
                  </button>
                </div>
              </div>
              <div>
                {certMode === 'directory' ? (
                  <div style={settingRowStyle}>
                    <div style={{ flex: 1 }}>
                      <div style={settingLabelStyle}>Certificate directory</div>
                      <div style={settingDescStyle}>
                        <strong>Backend directory</strong> containing cacert.crt, client-cert.crt, and client-private.pem
                      </div>
                    </div>
                    <input
                      type="text"
                      value={certDir}
                      onChange={(e) => setCertDir(e.target.value)}
                      placeholder="/var/lib/keylime/cv_ca"
                      style={{ ...selectStyle, width: '320px' }}
                      aria-label="Certificate directory"
                    />
                  </div>
                ) : (
                  <>
                    <div style={settingRowStyle}>
                      <div style={{ flex: 1 }}>
                        <div style={settingLabelStyle}>CA Certificate</div>
                        <div style={settingDescStyle}>Path to the CA certificate file on the backend server</div>
                      </div>
                      <input
                        type="text"
                        value={caCertPath}
                        onChange={(e) => setCaCertPath(e.target.value)}
                        placeholder="/var/lib/keylime/cv_ca/cacert.crt"
                        style={{ ...selectStyle, width: '320px' }}
                        aria-label="CA certificate path"
                      />
                    </div>

                    <div style={settingRowStyle}>
                      <div style={{ flex: 1 }}>
                        <div style={settingLabelStyle}>Client Certificate</div>
                        <div style={settingDescStyle}>Path to the client certificate file on the backend server</div>
                      </div>
                      <input
                        type="text"
                        value={certPath}
                        onChange={(e) => setCertPath(e.target.value)}
                        placeholder="/var/lib/keylime/cv_ca/client-cert.crt"
                        style={{ ...selectStyle, width: '320px' }}
                        aria-label="Client certificate path"
                      />
                    </div>

                    <div style={settingRowStyle}>
                      <div style={{ flex: 1 }}>
                        <div style={settingLabelStyle}>Client Key</div>
                        <div style={settingDescStyle}>Path to the client private key file on the backend server</div>
                      </div>
                      <input
                        type="text"
                        value={keyPath}
                        onChange={(e) => setKeyPath(e.target.value)}
                        placeholder="/var/lib/keylime/cv_ca/client-private.pem"
                        style={{ ...selectStyle, width: '320px' }}
                        aria-label="Client key path"
                      />
                    </div>
                  </>
                )}

                {certSaveStatus === 'error' && certErrorMsg && (
                  <div style={{
                    padding: '8px 12px',
                    fontSize: '12px',
                    color: 'var(--color-danger, #ea4335)',
                    background: 'var(--color-danger-bg, rgba(234,67,53,0.08))',
                    borderRadius: 'var(--radius-sm)',
                    marginTop: '4px',
                  }}>
                    {certErrorMsg}
                  </div>
                )}

                <div style={{ ...settingRowStyle, borderBottom: 'none', justifyContent: 'flex-end', gap: '12px' }}>
                  {certSaveStatus === 'saved' && (
                    <span style={{ color: 'var(--color-success, #34a853)', fontSize: '14px' }}>
                      Certificates configured
                    </span>
                  )}
                  <button
                    onClick={handleSaveCertificates}
                    disabled={!certHasChanges || certSaveStatus === 'saving'}
                    style={{
                      padding: '8px 24px',
                      fontSize: '14px',
                      fontWeight: 500,
                      border: 'none',
                      borderRadius: 'var(--radius-sm)',
                      background: certHasChanges ? 'var(--color-primary)' : 'var(--color-border)',
                      color: certHasChanges ? 'white' : 'var(--color-text-secondary)',
                      cursor: certHasChanges && certSaveStatus !== 'saving' ? 'pointer' : 'default',
                    }}
                  >
                    {certSaveStatus === 'saving' ? 'Applying...' : 'Apply'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeSection === 'visualization' && (
            <div className="section">
              <h2 className="section__title">Visualization Settings</h2>
              <div>
                <div style={settingRowStyle}>
                  <div>
                    <div style={settingLabelStyle}>Theme</div>
                    <div style={settingDescStyle}>Switch between light and dark appearance</div>
                  </div>
                  <select
                    value={viz.theme}
                    onChange={(e) => viz.setTheme(e.target.value as 'light' | 'dark')}
                    style={selectStyle}
                    aria-label="Theme"
                  >
                    <option value="light">Light</option>
                    <option value="dark">Dark</option>
                  </select>
                </div>

                <div style={settingRowStyle}>
                  <div>
                    <div style={settingLabelStyle}>Auto-refresh</div>
                    <div style={settingDescStyle}>Automatically refresh dashboard data</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={viz.autoRefresh}
                    onChange={(e) => viz.setAutoRefresh(e.target.checked)}
                    aria-label="Auto-refresh toggle"
                    style={{ width: 18, height: 18 }}
                  />
                </div>

                <div style={settingRowStyle}>
                  <div>
                    <div style={settingLabelStyle}>Refresh interval</div>
                    <div style={settingDescStyle}>Seconds between data refreshes</div>
                  </div>
                  <select
                    value={viz.refreshInterval}
                    onChange={(e) => viz.setRefreshInterval(Number(e.target.value))}
                    disabled={!viz.autoRefresh}
                    style={{
                      ...selectStyle,
                      opacity: viz.autoRefresh ? 1 : 0.5,
                      cursor: viz.autoRefresh ? 'pointer' : 'not-allowed',
                    }}
                    aria-label="Refresh interval"
                  >
                    {REFRESH_INTERVALS.map((s) => (
                      <option key={s} value={s}>{s}s</option>
                    ))}
                  </select>
                </div>

                <div style={settingRowStyle}>
                  <div>
                    <div style={settingLabelStyle}>Default time range</div>
                    <div style={settingDescStyle}>Initial time window when loading the dashboard</div>
                  </div>
                  <select
                    value={viz.defaultTimeRange}
                    onChange={(e) => viz.setDefaultTimeRange(e.target.value)}
                    style={selectStyle}
                    aria-label="Default time range"
                  >
                    {TIME_RANGES.map((r) => (
                      <option key={r.value} value={r.value}>{r.label}</option>
                    ))}
                  </select>
                </div>

                <div style={settingRowStyle}>
                  <div>
                    <div style={settingLabelStyle}>Chart labels</div>
                    <div style={settingDescStyle}>Show text labels on pie chart slices</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={viz.showChartLabels}
                    onChange={(e) => viz.setShowChartLabels(e.target.checked)}
                    aria-label="Show chart labels"
                    style={{ width: 18, height: 18 }}
                  />
                </div>

                <div style={settingRowStyle}>
                  <div>
                    <div style={settingLabelStyle}>Table page size</div>
                    <div style={settingDescStyle}>Default number of rows per table page</div>
                  </div>
                  <select
                    value={viz.tablePageSize}
                    onChange={(e) => viz.setTablePageSize(Number(e.target.value))}
                    style={selectStyle}
                    aria-label="Table page size"
                  >
                    {PAGE_SIZES.map((n) => (
                      <option key={n} value={n}>{n} rows</option>
                    ))}
                  </select>
                </div>

                <div style={settingRowStyle}>
                  <div>
                    <div style={settingLabelStyle}>Timezone</div>
                    <div style={settingDescStyle}>
                      {viz.timezoneAutoDetect
                        ? `Auto-detected: ${viz.timezone}`
                        : 'Manually selected timezone for all timestamps'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <button
                      onClick={() => viz.setTimezoneAutoDetect(!viz.timezoneAutoDetect)}
                      style={{
                        padding: '5px 14px',
                        fontSize: '12px',
                        fontWeight: viz.timezoneAutoDetect ? 600 : 400,
                        border: '1px solid var(--color-border)',
                        borderRadius: 'var(--radius-sm)',
                        background: viz.timezoneAutoDetect ? 'var(--color-primary)' : 'var(--color-surface)',
                        color: viz.timezoneAutoDetect ? 'white' : 'var(--color-text-secondary)',
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                      }}
                      aria-label="Auto-detect timezone"
                    >
                      Auto-Detect
                    </button>
                    <select
                      value={viz.timezone}
                      onChange={(e) => viz.setTimezone(e.target.value)}
                      disabled={viz.timezoneAutoDetect}
                      style={{
                        ...selectStyle,
                        opacity: viz.timezoneAutoDetect ? 0.5 : 1,
                        cursor: viz.timezoneAutoDetect ? 'not-allowed' : 'pointer',
                      }}
                      aria-label="Timezone"
                    >
                      {TIMEZONES.map((tz) => (
                        <option key={tz} value={tz}>{tz}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div style={settingRowStyle}>
                  <div>
                    <div style={settingLabelStyle}>Date format</div>
                    <div style={settingDescStyle}>Display format for dates in all timestamps</div>
                  </div>
                  <select
                    value={viz.dateFormat}
                    onChange={(e) => viz.setDateFormat(e.target.value as DateFormat)}
                    style={selectStyle}
                    aria-label="Date format"
                  >
                    {DATE_FORMATS.map((fmt) => (
                      <option key={fmt} value={fmt}>{fmt}</option>
                    ))}
                  </select>
                </div>

                <div style={{ ...settingRowStyle, borderBottom: 'none' }}>
                  <div>
                    <div style={settingLabelStyle}>Time format</div>
                    <div style={settingDescStyle}>12-hour (AM/PM) or 24-hour clock for all timestamps</div>
                  </div>
                  <select
                    value={viz.timeFormat}
                    onChange={(e) => viz.setTimeFormat(e.target.value as TimeFormat)}
                    style={selectStyle}
                    aria-label="Time format"
                  >
                    <option value="24h">24h (14:30:00)</option>
                    <option value="12h">12h (02:30:00 PM)</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {activeSection === 'compliance' && (
            <div className="section">
              <h2 className="section__title">Compliance Framework Reports</h2>
              <div style={{ display: 'grid', gap: '12px' }}>
                {COMPLIANCE_FRAMEWORKS.map((fw) => (
                  <div
                    key={fw}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '12px 16px',
                      border: '1px solid var(--color-border)',
                      borderRadius: 'var(--radius-sm)',
                    }}
                  >
                    <span style={{ fontWeight: 500 }}>{fw}</span>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        style={{
                          padding: '4px 12px',
                          fontSize: '12px',
                          border: '1px solid var(--color-border)',
                          borderRadius: 'var(--radius-sm)',
                          background: 'var(--color-surface)',
                          color: 'var(--color-text)',
                        }}
                      >
                        View Report
                      </button>
                      <button
                        style={{
                          padding: '4px 12px',
                          fontSize: '12px',
                          border: '1px solid var(--color-primary)',
                          borderRadius: 'var(--radius-sm)',
                          background: 'var(--color-primary)',
                          color: 'white',
                        }}
                      >
                        Export PDF
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeSection === 'alerts' && (
            <div className="section">
              <h2 className="section__title">Alert Thresholds</h2>
              {isAdmin() ? (
                <div className="placeholder">
                  <div className="placeholder__icon">&#x2699;</div>
                  <div className="placeholder__text">Alert threshold configuration</div>
                  <div className="placeholder__subtext">
                    Configure severity thresholds, auto-escalation SLA timeouts,
                    and multi-channel notification routing (Email, Slack, PagerDuty, OpsGenie).
                  </div>
                </div>
              ) : (
                <div className="placeholder">
                  <div className="placeholder__text">Admin access required</div>
                  <div className="placeholder__subtext">
                    You are logged in as {user?.role ?? 'viewer'}. Contact an admin to change alert thresholds.
                  </div>
                </div>
              )}
            </div>
          )}

          {activeSection === 'integrations' && (
            <div className="section">
              <h2 className="section__title">External Integrations</h2>
              <div className="placeholder">
                <div className="placeholder__icon">&#x1F517;</div>
                <div className="placeholder__text">SIEM and ticketing integrations</div>
                <div className="placeholder__subtext">
                  Configure Syslog CEF/LEEF, Splunk HEC, Elastic endpoints, and
                  ticketing systems (Jira, ServiceNow).
                </div>
              </div>
            </div>
          )}

          {activeSection === 'general' && (
            <div className="section">
              <h2 className="section__title">General Settings</h2>
              <div className="placeholder">
                <div className="placeholder__icon">&#x2699;</div>
                <div className="placeholder__text">Application preferences</div>
                <div className="placeholder__subtext">
                  Session timeout, theme preference, and auto-refresh interval configuration.
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
