/**
 * FR-107 / SR-032: inline guidance shown when a Keylime request fails
 * before a response exists — typically a missing or rejected TLS client
 * certificate. Web pages cannot select client certificates, so the fix
 * is always on the browser/OS side. The webtool never asks for, uploads,
 * or stores the private key.
 */
export function CertificateImportGuidance() {
  return (
    <div className="cert-guidance" role="note" aria-label="Client certificate import guidance">
      <strong>TLS client certificate required.</strong> The request was rejected before the
      service answered, which usually means the browser did not present the Keylime client
      certificate. Import the Verifier client certificate and its private key into your
      browser or operating-system certificate store, then reload this page and retry — your
      browser will offer the certificate automatically. The webtool never uploads or stores
      the private key; it is presented directly by your browser (SR-032).
    </div>
  );
}
