//! X-Wing hybrid KEM (X25519 + ML-KEM-768), draft-connolly-cfrg-xwing-kem-11.

use ml_kem::kem::{Decapsulate, KeyExport};
use ml_kem::{B32, MlKem768, Seed};
use sha3::{Digest, Sha3_256};
use shake::{ExtendableOutput, Shake256, Update};
use x25519_dalek::{PublicKey, StaticSecret};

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
    let mut expanded = [0u8; 96];
    Shake256::default()
        .chain(sk)
        .finalize_xof_into(&mut expanded);

    let mut seed = Seed::default();
    seed.copy_from_slice(&expanded[..64]);
    let x25519 = StaticSecret::from(<[u8; 32]>::try_from(&expanded[64..]).expect("32 bytes"));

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

pub fn public_key(sk: &[u8; SECRET_KEY_LEN]) -> Vec<u8> {
    let keys = expand(sk);
    let mut pk = keys.mlkem.encapsulation_key().to_bytes().to_vec();
    pk.extend_from_slice(keys.x25519_public.as_bytes());

    pk
}

pub fn encapsulate_derand(
    pk: &[u8],
    eseed: &[u8; ENCAPSULATION_SEED_LEN],
) -> Result<(Vec<u8>, [u8; 32]), String> {
    if pk.len() != PUBLIC_KEY_LEN {
        return Err(format!("public key must be {PUBLIC_KEY_LEN} bytes"));
    }
    let (pk_m, pk_x) = pk.split_at(MLKEM_PUBLIC_KEY_LEN);

    let ek_m = EncapsulationKey::new(pk_m.try_into().expect("1184 bytes"))
        .map_err(|_| "invalid ML-KEM public key".to_string())?;
    let mut m = B32::default();
    m.copy_from_slice(&eseed[..32]);
    let (ct_m, ss_m) = ek_m.encapsulate_deterministic(&m);

    let ek_x = StaticSecret::from(<[u8; 32]>::try_from(&eseed[32..]).expect("32 bytes"));
    let ct_x = PublicKey::from(&ek_x);
    let pk_x_bytes = <[u8; 32]>::try_from(pk_x).expect("32 bytes");
    let ss_x = ek_x.diffie_hellman(&PublicKey::from(pk_x_bytes));

    let ss = combine(&ss_m, ss_x.as_bytes(), ct_x.as_bytes(), pk_x);
    let mut ct = ct_m.to_vec();
    ct.extend_from_slice(ct_x.as_bytes());

    Ok((ct, ss))
}

pub fn decapsulate(sk: &[u8; SECRET_KEY_LEN], ct: &[u8]) -> Result<[u8; 32], String> {
    if ct.len() != CIPHERTEXT_LEN {
        return Err(format!("ciphertext must be {CIPHERTEXT_LEN} bytes"));
    }
    let (ct_m, ct_x) = ct.split_at(MLKEM_CIPHERTEXT_LEN);
    let keys = expand(sk);

    let ss_m = keys
        .mlkem
        .decapsulate_slice(ct_m)
        .map_err(|_| "invalid ML-KEM ciphertext".to_string())?;
    let ct_x_bytes = <[u8; 32]>::try_from(ct_x).expect("32 bytes");
    let ss_x = keys.x25519.diffie_hellman(&PublicKey::from(ct_x_bytes));

    Ok(combine(
        &ss_m,
        ss_x.as_bytes(),
        ct_x,
        keys.x25519_public.as_bytes(),
    ))
}
