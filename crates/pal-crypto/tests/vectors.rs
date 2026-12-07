//! Known-answer tests: X-Wing against draft-connolly-cfrg-xwing-kem-11 Appendix C,
//! ML-DSA-65 against Wycheproof (`C2SP/wycheproof` `testvectors_v1`).

use ml_dsa::{B32, Keypair, MlDsa65, SigningKey};
use pal_crypto::{composite, xwing};
use serde::Deserialize;

fn hex(s: &str) -> Vec<u8> {
    hex::decode(s).expect("hex")
}

fn load<T: for<'de> Deserialize<'de>>(name: &str) -> T {
    let path = format!("{}/tests/vectors/{name}", env!("CARGO_MANIFEST_DIR"));
    serde_json::from_str(&std::fs::read_to_string(path).expect("vector file")).expect("json")
}

#[derive(Deserialize)]
struct XWingVector {
    seed: String,
    pk: String,
    eseed: String,
    ct: String,
    ss: String,
}

#[test]
fn xwing_matches_every_draft_vector() {
    let vectors: Vec<XWingVector> = load("xwing-draft-11.json");
    assert_eq!(vectors.len(), 3);

    for v in vectors {
        let sk: [u8; 32] = hex(&v.seed).try_into().unwrap();
        let eseed: [u8; 64] = hex(&v.eseed).try_into().unwrap();

        assert_eq!(xwing::public_key(&sk), hex(&v.pk));
        let (ct, ss) = xwing::encapsulate_derand(&hex(&v.pk), &eseed).unwrap();
        assert_eq!(ct, hex(&v.ct));
        assert_eq!(ss.to_vec(), hex(&v.ss));
        assert_eq!(xwing::decapsulate(&sk, &ct).unwrap().to_vec(), hex(&v.ss));
    }
}

#[derive(Deserialize)]
struct WycheproofFile {
    #[serde(rename = "testGroups")]
    groups: Vec<WycheproofGroup>,
}

#[derive(Deserialize)]
struct WycheproofGroup {
    #[serde(rename = "privateSeed", default)]
    private_seed: Option<String>,
    #[serde(rename = "publicKey")]
    public_key: Option<String>,
    tests: Vec<WycheproofTest>,
}

#[derive(Deserialize)]
struct WycheproofTest {
    #[serde(rename = "tcId")]
    id: usize,
    msg: String,
    ctx: Option<String>,
    sig: Option<String>,
    result: String,
    #[serde(default)]
    randomized: bool,
}

#[test]
fn mldsa_signs_every_wycheproof_vector_deterministically() {
    let file: WycheproofFile = load("mldsa_65_sign_seed_test.json");
    let mut checked = 0;

    for group in file.groups {
        let seed_bytes = hex(group.private_seed.as_deref().unwrap_or(""));
        if seed_bytes.len() != 32 {
            assert!(group.tests.iter().all(|t| t.result == "invalid"));
            checked += group.tests.len();
            continue;
        }

        let mut seed = B32::default();
        seed.copy_from_slice(&seed_bytes);
        let key = SigningKey::<MlDsa65>::from_seed(&seed);
        let public_key = group.public_key.as_deref().unwrap();
        assert_eq!(key.verifying_key().encode().to_vec(), hex(public_key));

        for t in group.tests {
            let ctx = hex(t.ctx.as_deref().unwrap_or(""));
            let msg = hex(&t.msg);
            let signed = composite::mldsa_sign(&key, &ctx, &msg, &[0u8; 32]);
            let expected = hex(t.sig.as_deref().unwrap_or(""));

            match (t.result.as_str(), t.randomized) {
                ("valid", false) => assert_eq!(signed.unwrap(), expected, "tcId {}", t.id),
                ("valid", true) => {
                    assert!(composite::mldsa_verify(
                        hex(public_key).as_slice(),
                        &ctx,
                        &msg,
                        &expected
                    ));
                }
                _ => assert!(signed.is_err(), "tcId {} should be refused", t.id),
            }

            checked += 1;
        }
    }

    // 2026-12-07: the 17 external-mu vectors are dropped from the file; PAL never signs a precomputed mu
    assert_eq!(checked, 88);
}

#[test]
fn mldsa_verifies_every_wycheproof_vector() {
    let file: WycheproofFile = load("mldsa_65_verify_test.json");
    let mut checked = 0;

    for group in file.groups {
        let pk = hex(group.public_key.as_deref().unwrap_or(""));

        for t in group.tests {
            let ctx = hex(t.ctx.as_deref().unwrap_or(""));
            let sig = hex(t.sig.as_deref().unwrap_or(""));
            let ok = composite::mldsa_verify(&pk, &ctx, &hex(&t.msg), &sig);
            assert_eq!(ok, t.result == "valid", "tcId {}", t.id);
            checked += 1;
        }
    }

    assert_eq!(checked, 210);
}
