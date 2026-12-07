//! X-Wing hybrid KEM (X25519 + ML-KEM-768), draft-connolly-cfrg-xwing-kem-11.

use ml_kem::kem::{Decapsulate, KeyExport};
use ml_kem::{B32, MlKem768, Seed};
use sha3::{Digest, Sha3_256};
use shake::{ExtendableOutput, Shake256, Update, XofReader};
use x25519_dalek::{PublicKey, StaticSecret};

use crate::bytes::split_exact;

type DecapsulationKey = ml_kem::DecapsulationKey<MlKem768>;
type EncapsulationKey = ml_kem::EncapsulationKey<MlKem768>;

pub const SECRET_KEY_LEN: usize = 32;
pub const PUBLIC_KEY_LEN: usize = 1216;
pub const CIPHERTEXT_LEN: usize = 1120;
pub const ENCAPSULATION_SEED_LEN: usize = 64;

const MLKEM_PUBLIC_KEY_LEN: usize = 1184;
const MLKEM_CIPHERTEXT_LEN: usize = 1088;
const LABEL: &[u8; 6] = b"\\.//^\\";

struct Expanded {
    mlkem: DecapsulationKey,
    x25519: StaticSecret,
    x25519_public: PublicKey,
}

fn expand(sk: &[u8; SECRET_KEY_LEN]) -> Expanded {
    let mut xof = Shake256::default().chain(sk).finalize_xof();
    let mut seed = Seed::default();
    xof.read(&mut seed);
    let mut x25519_bytes = [0u8; 32];
    xof.read(&mut x25519_bytes);
    let x25519 = StaticSecret::from(x25519_bytes);

    Expanded {
        mlkem: DecapsulationKey::from_seed(seed),
        x25519_public: PublicKey::from(&x25519),
        x25519,
    }
}

fn combine(ss_m: &[u8], ss_x: &[u8], ct_x: &[u8], pk_x: &[u8]) -> [u8; 32] {
    Sha3_256::new()
        .chain_update(ss_m)
        .chain_update(ss_x)
        .chain_update(ct_x)
        .chain_update(pk_x)
        .chain_update(LABEL)
        .finalize()
        .into()
}

#[must_use]
pub fn public_key(sk: &[u8; SECRET_KEY_LEN]) -> Vec<u8> {
    let keys = expand(sk);
    let mut pk = keys.mlkem.encapsulation_key().to_bytes().to_vec();
    pk.extend_from_slice(keys.x25519_public.as_bytes());

    pk
}

pub fn encapsulate_derand(pk: &[u8], eseed: &[u8]) -> Result<(Vec<u8>, [u8; 32]), String> {
    let (pk_m, pk_x) = split_exact::<MLKEM_PUBLIC_KEY_LEN, 32>(pk)
        .ok_or_else(|| format!("public key must be {PUBLIC_KEY_LEN} bytes"))?;
    let (m, x) = split_exact::<32, 32>(eseed)
        .ok_or_else(|| format!("encapsulation seed must be {ENCAPSULATION_SEED_LEN} bytes"))?;

    let ek_m = EncapsulationKey::new(&(*pk_m).into())
        .map_err(|_| "invalid ML-KEM public key".to_string())?;
    let (ct_m, ss_m) = ek_m.encapsulate_deterministic(&B32::from(*m));

    let ek_x = StaticSecret::from(*x);
    let ct_x = PublicKey::from(&ek_x);
    let ss_x = ek_x.diffie_hellman(&PublicKey::from(*pk_x));

    let ss = combine(&ss_m, ss_x.as_bytes(), ct_x.as_bytes(), pk_x);
    let mut ct = ct_m.to_vec();
    ct.extend_from_slice(ct_x.as_bytes());

    Ok((ct, ss))
}

pub fn decapsulate(sk: &[u8; SECRET_KEY_LEN], ct: &[u8]) -> Result<[u8; 32], String> {
    let (ct_m, ct_x) = split_exact::<MLKEM_CIPHERTEXT_LEN, 32>(ct)
        .ok_or_else(|| format!("ciphertext must be {CIPHERTEXT_LEN} bytes"))?;
    let keys = expand(sk);

    let ss_m = keys
        .mlkem
        .decapsulate_slice(ct_m)
        .map_err(|_| "invalid ML-KEM ciphertext".to_string())?;
    let ss_x = keys.x25519.diffie_hellman(&PublicKey::from(*ct_x));

    Ok(combine(
        &ss_m,
        ss_x.as_bytes(),
        ct_x,
        keys.x25519_public.as_bytes(),
    ))
}
