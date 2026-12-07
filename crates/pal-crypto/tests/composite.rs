use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use pal_crypto::{composite, handle_input, xwing};
use serde_json::{Value, json};
use sha3::{Digest, Sha3_256};

const SK: [u8; 32] = [7u8; 32];
const RND: [u8; 32] = [9u8; 32];

fn signed(ctx: &[u8], msg: &[u8]) -> Vec<u8> {
    composite::sign_with(&SK, ctx, msg, &RND).unwrap()
}

#[test]
fn a_signature_verifies_only_for_its_key_context_and_message() {
    let pk = composite::public_key(&SK);
    let sig = signed(b"log", b"entry 1");

    assert_eq!(pk.len(), composite::PUBLIC_KEY_LEN);
    assert_eq!(sig.len(), composite::SIGNATURE_LEN);
    assert!(composite::verify(&pk, b"log", b"entry 1", &sig).unwrap());
    assert!(!composite::verify(&pk, b"log", b"entry 2", &sig).unwrap());
    assert!(!composite::verify(&pk, b"manifest", b"entry 1", &sig).unwrap());
    let other = composite::public_key(&[8u8; 32]);
    assert!(!composite::verify(&other, b"log", b"entry 1", &sig).unwrap());
}

#[test]
fn breaking_either_half_breaks_the_signature() {
    let pk = composite::public_key(&SK);
    let sig = signed(b"", b"m");

    for index in [1, 64, 65, composite::SIGNATURE_LEN - 1] {
        let mut broken = sig.clone();
        broken[index] ^= 1;
        assert!(
            !composite::verify(&pk, b"", b"m", &broken).unwrap(),
            "byte {index}"
        );
    }
}

#[test]
fn a_wrong_version_or_length_is_refused() {
    let pk = composite::public_key(&SK);
    let mut sig = signed(b"", b"m");
    sig[0] = 2;
    assert!(!composite::verify(&pk, b"", b"m", &sig).unwrap());
    assert!(!composite::verify(&pk, b"", b"m", &sig[..10]).unwrap());

    let mut bad_pk = pk.clone();
    bad_pk[0] = 2;
    assert!(!composite::verify(&bad_pk, b"", b"m", &signed(b"", b"m")).unwrap());
    assert!(!composite::verify(&pk[..10], b"", b"m", &signed(b"", b"m")).unwrap());
    assert!(composite::sign_with(&SK, &[0u8; 256], b"m", &RND).is_err());
}

/// The identity point, which has order 1: with R the identity and s = 0, the
/// cofactorless equation [s]B = R + [k]A holds for every message.
const SMALL_ORDER_POINT: [u8; 32] = {
    let mut p = [0u8; 32];
    p[0] = 1;
    p
};

#[test]
fn a_small_order_ed25519_key_is_refused_even_beside_a_valid_mldsa_half() {
    let pk = composite::public_key(&SK);
    let sig = signed(b"", b"m");
    let mut weak_pk = pk.clone();
    weak_pk[1..33].copy_from_slice(&SMALL_ORDER_POINT);
    let mut forged = sig.clone();
    forged[1..33].copy_from_slice(&SMALL_ORDER_POINT);
    forged[33..65].copy_from_slice(&[0u8; 32]);

    assert!(!composite::verify(&weak_pk, b"", b"m", &forged).unwrap());
    assert!(!composite::verify(&weak_pk, b"", b"any other message", &forged).unwrap());
}

#[test]
fn a_malformed_key_in_a_batch_answers_false_and_the_rest_still_verify() {
    let sig = handle_input(&json!({ "op": "sig-keygen" }));
    let msg = B64.encode(b"m");
    let s = handle_input(&json!({ "op": "sign", "sk": sig["sk"], "msg": msg }));
    let request = |pk: &Value| json!({ "op": "verify", "pk": pk, "msg": msg, "sig": s["sig"] });
    let results = handle_input(&json!({
        "batch": [request(&json!(B64.encode([1u8; 7]))), request(&sig["pk"])]
    }));

    assert_eq!(results["results"][0], json!({ "ok": false }));
    assert_eq!(results["results"][1], json!({ "ok": true }));
}

/// Pins the wire format: a change to key expansion, labels or layout changes these hashes.
#[test]
fn the_wire_format_is_stable() {
    let digest = |bytes: &[u8]| hex::encode(Sha3_256::digest(bytes));

    assert_eq!(
        digest(&composite::public_key(&SK)),
        "2d8bf1f64520d1066e5a0f48ec8d5132a8c7e88a92a9e167f7d364b65dcb9d95"
    );
    assert_eq!(
        digest(&signed(b"ctx", b"msg")),
        "34935384a66d808029706eded8905c040c152394ceb9207382bb7868a191ede8"
    );
}

fn field(v: &Value, name: &str) -> Vec<u8> {
    B64.decode(v[name].as_str().unwrap()).unwrap()
}

#[test]
fn the_protocol_round_trips_a_batch() {
    let kem = handle_input(&json!({ "op": "kem-keygen" }));
    let sig = handle_input(&json!({ "op": "sig-keygen" }));
    let pk = kem["pk"].clone();
    let encaps = handle_input(&json!({
        "batch": [{ "op": "kem-encap", "pk": pk }, { "op": "kem-encap", "pk": pk }, { "op": "nope" }]
    }));
    let results = encaps["results"].as_array().unwrap();

    assert_eq!(results.len(), 3);
    assert_eq!(results[2]["error"], "unknown op nope");
    assert_ne!(results[0]["ss"], results[1]["ss"]);

    for r in &results[..2] {
        let ss = handle_input(&json!({ "op": "kem-decap", "sk": kem["sk"], "ct": r["ct"] }));
        assert_eq!(ss["ss"], r["ss"]);
        assert_eq!(field(r, "ct").len(), xwing::CIPHERTEXT_LEN);
    }

    let msg = B64.encode(b"hello");
    let s = handle_input(
        &json!({ "op": "sign", "sk": sig["sk"], "msg": msg, "ctx": B64.encode(b"c") }),
    );
    let ok = |ctx: &str| {
        handle_input(&json!({ "op": "verify", "pk": sig["pk"], "msg": msg, "ctx": B64.encode(ctx), "sig": s["sig"] }))["ok"]
            .clone()
    };
    assert_eq!(ok("c"), json!(true));
    assert_eq!(ok("d"), json!(false));
}

#[test]
fn the_protocol_reports_bad_input_instead_of_crashing() {
    let cases = [
        (json!({}), "missing op"),
        (json!({ "op": "kem-encap" }), "missing field pk"),
        (json!({ "op": "kem-encap", "pk": "!!" }), "pk is not base64"),
        (
            json!({ "op": "kem-encap", "pk": B64.encode([0u8; 3]) }),
            "public key must be 1216 bytes",
        ),
        (
            json!({ "op": "kem-decap", "sk": B64.encode([0u8; 31]), "ct": "" }),
            "sk must be 32 bytes",
        ),
    ];

    for (request, error) in cases {
        assert_eq!(handle_input(&request)["error"], error);
    }

    assert_eq!(handle_input(&json!({ "op": "version" }))["protocol"], 1);
}
