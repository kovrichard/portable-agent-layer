#![deny(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

mod bytes;
pub mod composite;
pub mod xwing;

use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use serde_json::{Value, json};

pub const PROTOCOL: u32 = 1;

fn random<const N: usize>() -> Result<[u8; N], String> {
    let mut out = [0u8; N];
    getrandom::fill(&mut out).map_err(|e| format!("no randomness: {e}"))?;

    Ok(out)
}

fn field(req: &Value, name: &str) -> Result<Vec<u8>, String> {
    let text = req
        .get(name)
        .and_then(Value::as_str)
        .ok_or_else(|| format!("missing field {name}"))?;

    B64.decode(text)
        .map_err(|_| format!("{name} is not base64"))
}

fn optional_field(req: &Value, name: &str) -> Result<Vec<u8>, String> {
    if req.get(name).is_none() {
        return Ok(Vec::new());
    }

    field(req, name)
}

fn fixed<const N: usize>(req: &Value, name: &str) -> Result<[u8; N], String> {
    <[u8; N]>::try_from(field(req, name)?).map_err(|_| format!("{name} must be {N} bytes"))
}

fn b64(bytes: &[u8]) -> Value {
    Value::String(B64.encode(bytes))
}

fn kem_keygen() -> Result<Value, String> {
    let sk = random::<{ xwing::SECRET_KEY_LEN }>()?;

    Ok(json!({ "sk": b64(&sk), "pk": b64(&xwing::public_key(&sk)) }))
}

fn kem_encap(req: &Value) -> Result<Value, String> {
    let eseed = random::<{ xwing::ENCAPSULATION_SEED_LEN }>()?;
    let (ct, ss) = xwing::encapsulate_derand(&field(req, "pk")?, &eseed)?;

    Ok(json!({ "ct": b64(&ct), "ss": b64(&ss) }))
}

fn kem_decap(req: &Value) -> Result<Value, String> {
    let ss = xwing::decapsulate(&fixed(req, "sk")?, &field(req, "ct")?)?;

    Ok(json!({ "ss": b64(&ss) }))
}

fn sig_keygen() -> Result<Value, String> {
    let sk = random::<{ composite::SECRET_KEY_LEN }>()?;

    Ok(json!({ "sk": b64(&sk), "pk": b64(&composite::public_key(&sk)) }))
}

fn sign(req: &Value) -> Result<Value, String> {
    let sig = composite::sign_with(
        &fixed(req, "sk")?,
        &optional_field(req, "ctx")?,
        &field(req, "msg")?,
        &random()?,
    )?;

    Ok(json!({ "sig": b64(&sig) }))
}

fn verify(req: &Value) -> Result<Value, String> {
    let ok = composite::verify(
        &field(req, "pk")?,
        &optional_field(req, "ctx")?,
        &field(req, "msg")?,
        &field(req, "sig")?,
    )?;

    Ok(json!({ "ok": ok }))
}

fn version() -> Value {
    json!({
        "protocol": PROTOCOL,
        "version": env!("CARGO_PKG_VERSION"),
        "kem": "X-Wing (X25519 + ML-KEM-768), draft-connolly-cfrg-xwing-kem-11",
        "signature": format!("Ed25519 + ML-DSA-65 composite, v{}", composite::VERSION),
    })
}

/// One request: `{"op": "...", ...fields}`. Errors come back as `{"error": "..."}`.
pub fn handle(req: &Value) -> Value {
    let result = match req.get("op").and_then(Value::as_str) {
        Some("kem-keygen") => kem_keygen(),
        Some("kem-encap") => kem_encap(req),
        Some("kem-decap") => kem_decap(req),
        Some("sig-keygen") => sig_keygen(),
        Some("sign") => sign(req),
        Some("verify") => verify(req),
        Some("version") => Ok(version()),
        Some(other) => Err(format!("unknown op {other}")),
        None => Err("missing op".into()),
    };

    result.unwrap_or_else(|error| json!({ "error": error }))
}

/// A batch `{"batch": [...]}` answers `{"results": [...]}` in order; anything else is one request.
pub fn handle_input(input: &Value) -> Value {
    match input.get("batch").and_then(Value::as_array) {
        Some(requests) => json!({ "results": requests.iter().map(handle).collect::<Vec<_>>() }),
        None => handle(input),
    }
}
