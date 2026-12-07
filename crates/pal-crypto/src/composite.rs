//! Ed25519 + ML-DSA-65 composite signatures: a signature is valid only when both halves verify.

use ed25519_dalek::Signer;
use ml_dsa::{B32, EncodedVerifyingKey, Keypair, MlDsa65, Signature, SigningKey, VerifyingKey};
use shake::{ExtendableOutput, Shake256, Update, XofReader};

use crate::bytes::split_exact;

pub const VERSION: u8 = 1;
pub const SECRET_KEY_LEN: usize = 32;
const MLDSA_PUBLIC_KEY_LEN: usize = 1952;
const MLDSA_SIGNATURE_LEN: usize = 3309;
pub const PUBLIC_KEY_LEN: usize = 1 + 32 + MLDSA_PUBLIC_KEY_LEN;
pub const SIGNATURE_LEN: usize = 1 + 64 + MLDSA_SIGNATURE_LEN;

const SEED_LABEL: &[u8] = b"PAL-composite-sig-v1-keygen";
const MESSAGE_LABEL: &[u8] = b"PAL-composite-sig-v1";

struct Keys {
    ed25519: ed25519_dalek::SigningKey,
    mldsa: SigningKey<MlDsa65>,
}

fn expand(sk: &[u8; SECRET_KEY_LEN]) -> Keys {
    let mut xof = Shake256::default()
        .chain(SEED_LABEL)
        .chain(sk)
        .finalize_xof();
    let mut ed25519_seed = [0u8; 32];
    xof.read(&mut ed25519_seed);
    let mut mldsa_seed = B32::default();
    xof.read(&mut mldsa_seed);

    Keys {
        ed25519: ed25519_dalek::SigningKey::from_bytes(&ed25519_seed),
        mldsa: SigningKey::from_seed(&mldsa_seed),
    }
}

/// The context's length as the one byte both schemes prefix it with.
fn context_len(ctx: &[u8]) -> Result<u8, String> {
    u8::try_from(ctx.len()).map_err(|_| "context must be at most 255 bytes".into())
}

/// What Ed25519 signs: the label and the context bind it to this scheme and purpose.
fn ed25519_message(ctx: &[u8], msg: &[u8]) -> Result<Vec<u8>, String> {
    let mut out = Vec::with_capacity(MESSAGE_LABEL.len() + 1 + ctx.len() + msg.len());
    out.extend_from_slice(MESSAGE_LABEL);
    out.push(context_len(ctx)?);
    out.extend_from_slice(ctx);
    out.extend_from_slice(msg);

    Ok(out)
}

#[must_use]
pub fn public_key(sk: &[u8; SECRET_KEY_LEN]) -> Vec<u8> {
    let keys = expand(sk);
    let mut pk = vec![VERSION];
    pk.extend_from_slice(keys.ed25519.verifying_key().as_bytes());
    pk.extend_from_slice(&keys.mldsa.verifying_key().encode());

    pk
}

/// FIPS 204 Algorithm 2 (hedged), with `rnd` from the caller so tests can pin it.
pub fn sign_with(
    sk: &[u8; SECRET_KEY_LEN],
    ctx: &[u8],
    msg: &[u8],
    rnd: &[u8; 32],
) -> Result<Vec<u8>, String> {
    let keys = expand(sk);
    let ed = keys.ed25519.sign(&ed25519_message(ctx, msg)?);
    let ml = mldsa_sign(&keys.mldsa, ctx, msg, rnd)?;

    let mut sig = vec![VERSION];
    sig.extend_from_slice(&ed.to_bytes());
    sig.extend_from_slice(&ml);

    Ok(sig)
}

/// ML-DSA-65.Sign (FIPS 204 Algorithm 2): M' = 0 || len(ctx) || ctx || msg. Public for the vector tests.
pub fn mldsa_sign(
    key: &SigningKey<MlDsa65>,
    ctx: &[u8],
    msg: &[u8],
    rnd: &[u8; 32],
) -> Result<Vec<u8>, String> {
    let prefix = [0u8, context_len(ctx)?];

    Ok(key
        .expanded_key()
        .sign_internal(&[&prefix, ctx, msg], &B32::from(*rnd))
        .encode()
        .to_vec())
}

/// ML-DSA-65.Verify (FIPS 204 Algorithm 3). Public for the vector tests.
#[must_use]
pub fn mldsa_verify(pk: &[u8], ctx: &[u8], msg: &[u8], sig: &[u8]) -> bool {
    let Ok(encoded) = EncodedVerifyingKey::<MlDsa65>::try_from(pk) else {
        return false;
    };
    let key = VerifyingKey::<MlDsa65>::decode(&encoded);

    Signature::<MlDsa65>::try_from(sig).is_ok_and(|s| key.verify_with_context(msg, ctx, &s))
}

/// The Ed25519 and ML-DSA parts after the version byte, or `None` when the version or length is wrong.
fn versioned<const ED: usize, const ML: usize>(bytes: &[u8]) -> Option<(&[u8; ED], &[u8; ML])> {
    match bytes.split_first() {
        Some((&VERSION, rest)) => split_exact(rest),
        _ => None,
    }
}

/// False for a key or signature of the wrong shape, so one bad item cannot fail a batch.
/// Ed25519 is checked strictly: small-order keys and non-canonical points are refused.
pub fn verify(pk: &[u8], ctx: &[u8], msg: &[u8], sig: &[u8]) -> Result<bool, String> {
    let message = ed25519_message(ctx, msg)?;
    let Some((ed_key, ml_key)) = versioned::<32, MLDSA_PUBLIC_KEY_LEN>(pk) else {
        return Ok(false);
    };
    let Some((ed_signature, ml_signature)) = versioned::<64, MLDSA_SIGNATURE_LEN>(sig) else {
        return Ok(false);
    };
    let Ok(ed_key) = ed25519_dalek::VerifyingKey::from_bytes(ed_key) else {
        return Ok(false);
    };

    let ed_ok = ed_key
        .verify_strict(
            &message,
            &ed25519_dalek::Signature::from_bytes(ed_signature),
        )
        .is_ok();

    Ok(ed_ok && mldsa_verify(ml_key, ctx, msg, ml_signature))
}
