/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import * as crypto from 'crypto';
import { IAsterUpdateManifest, orbitManifestSigningPayload } from '../common/orbitUpdateManifest.js';

// Public key only — safe to ship in source. The matching private key is
// held outside this repo as aster-update-private.pem / ORBIT_UPDATE_SIGNING_KEY
// (never commit the PEM). See scripts/update-latest-json.js for signing.
//
// Key history:
//   v0.5.0  yB0jmEMM…OfneE= (inherited from upstream Orbit; private key lost,
//           and the published 0.5.4 manifest never verified against it)
//   v1.1.4  rotated to this key. Builds at or below 1.1.3 embed the old key, so
//           they cannot verify manifests signed from here on — they were already
//           unable to auto-update, so those users need one manual install.
// Keep in sync with PUBLIC_KEY_BASE64 in scripts/verify-update-manifest.js.
const ORBIT_UPDATE_PUBLIC_KEY_BASE64 = 'QfQmySSqmCMbsX/L1/IcnM0g9+a09uW+1APcfvytwog=';

function toSpkiDer(rawPublicKey: Buffer): Buffer {
	// Ed25519 SubjectPublicKeyInfo prefix for a raw 32-byte public key (RFC 8410).
	const prefix = Buffer.from('302a300506032b6570032100', 'hex');
	return Buffer.concat([prefix, rawPublicKey]);
}

let cachedPublicKey: crypto.KeyObject | undefined;
function getPublicKey(): crypto.KeyObject {
	if (!cachedPublicKey) {
		const der = toSpkiDer(Buffer.from(ORBIT_UPDATE_PUBLIC_KEY_BASE64, 'base64'));
		cachedPublicKey = crypto.createPublicKey({ key: der, format: 'der', type: 'spki' });
	}
	return cachedPublicKey;
}

/**
 * Returns true only if `manifest.signature` is a valid Ed25519 signature
 * over {@link orbitManifestSigningPayload} from our release key. A missing
 * or invalid signature returns false — callers must treat that the same
 * as a missing sha256 (refuse to auto-install, direct the user to the
 * manual releases page).
 */
export function verifyAsterManifestSignature(manifest: IAsterUpdateManifest): boolean {
	if (!manifest.signature) {
		return false;
	}
	try {
		const signatureBytes = Buffer.from(manifest.signature, 'base64');
		const payload = Buffer.from(orbitManifestSigningPayload(manifest), 'utf8');
		return crypto.verify(null, payload, getPublicKey(), signatureBytes);
	} catch {
		return false;
	}
}
