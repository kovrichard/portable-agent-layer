//! Ed25519 + ML-DSA-65 composite signatures: a signature is valid only when both halves verify.

use ed25519_dalek::{Signer, Verifier};
use ml_dsa::{B32, EncodedVerifyingKey, Keypair, MlDsa65, Signature, SigningKey, VerifyingKey};
use shake::{ExtendableOutput, Shake256, Update};

pub const VERSION: u8 = 1;
pub const SECRET_KEY_LEN: usize = 32;
pub const PUBLIC_KEY_LEN: usize = 1 + 32 + 1952;
pub const SIGNATURE_LEN: usize = 1 + 64 + 3309;

const SEED_LABEL: &[u8] = b"PAL-composite-sig-v1-keygen";
const MESSAGE_LABEL: &[u8] = b"PAL-composite-sig-v1";

struct Keys {
    ed25519: ed25519_dalek::SigningKey,
    mldsa: SigningKey<MlDsa65>,
}

fn expand(sk: &[u8; SECRET_KEY_LEN]) -> Keys {
    let mut expanded = [0u8; 64];
    Shake256::default()
        .chain(SEED_LABEL)
        .chain(sk)
        .finalize_xof_into(&mut expanded);

    let mut mldsa_seed = B32::default();
    mldsa_seed.copy_from_slice(&expanded[32..]);

    Keys {
        ed25519: ed25519_dalek::SigningKey::from_bytes(
            &<[u8; 32]>::try_from(&expanded[..32]).expect("32 bytes"),
        ),
        mldsa: SigningKey::from_seed(&mldsa_seed),
    }
}

fn check_context(ctx: &[u8]) -> Result<(), String> {
    if ctx.len() > 255 {
        return Err("context must be at most 255 bytes".into());
    }

    Ok(())
}

/// What Ed25519 signs: the label and the context bind it to this scheme and purpose.
fn ed25519_message(ctx: &[u8], msg: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(MESSAGE_LABEL.len() + 1 + ctx.len() + msg.len());
    out.extend_from_slice(MESSAGE_LABEL);
    out.push(ctx.len() as u8);
    out.extend_from_slice(ctx);
    out.extend_from_slice(msg);

    out
}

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
    check_context(ctx)?;
    let keys = expand(sk);

    let ed = keys.ed25519.sign(&ed25519_message(ctx, msg));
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
    check_context(ctx)?;
    let mut rnd_array = B32::default();
    rnd_array.copy_from_slice(rnd);
    let prefix = [0u8, ctx.len() as u8];

    Ok(key
        .expanded_key()
        .sign_internal(&[&prefix, ctx, msg], &rnd_array)
        .encode()
        .to_vec())
}

/// ML-DSA-65.Verify (FIPS 204 Algorithm 3). Public for the vector tests.
pub fn mldsa_verify(pk: &[u8], ctx: &[u8], msg: &[u8], sig: &[u8]) -> bool {
    let Ok(encoded) = EncodedVerifyingKey::<MlDsa65>::try_from(pk) else {
        return false;
    };
    let key = VerifyingKey::<MlDsa65>::decode(&encoded);

    Signature::<MlDsa65>::try_from(sig)
        .map(|s| key.verify_with_context(msg, ctx, &s))
        .unwrap_or(false)
}

pub fn verify(pk: &[u8], ctx: &[u8], msg: &[u8], sig: &[u8]) -> Result<bool, String> {
    check_context(ctx)?;
    if pk.len() != PUBLIC_KEY_LEN || pk[0] != VERSION {
        return Err(format!(
            "public key must be {PUBLIC_KEY_LEN} bytes, version {VERSION}"
        ));
    }
    if sig.len() != SIGNATURE_LEN || sig[0] != VERSION {
        return Ok(false);
    }

    let ed_pk = ed25519_dalek::VerifyingKey::from_bytes(
        &<[u8; 32]>::try_from(&pk[1..33]).expect("32 bytes"),
    )
    .map_err(|_| "invalid Ed25519 public key".to_string())?;
    let ed_sig =
        ed25519_dalek::Signature::from_bytes(&<[u8; 64]>::try_from(&sig[1..65]).expect("64"));
    let ed_ok = ed_pk.verify(&ed25519_message(ctx, msg), &ed_sig).is_ok();

    let ml_ok = mldsa_verify(&pk[33..], ctx, msg, &sig[65..]);

    Ok(ed_ok && ml_ok)
}
