#![deny(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::io::{Read, Write};
use std::process::ExitCode;

fn main() -> ExitCode {
    let mut input = String::new();
    if std::io::stdin().read_to_string(&mut input).is_err() {
        eprintln!("pal-crypto: could not read stdin");

        return ExitCode::FAILURE;
    }

    let Ok(request) = serde_json::from_str(&input) else {
        eprintln!("pal-crypto: stdin is not JSON");

        return ExitCode::FAILURE;
    };

    let response = pal_crypto::handle_input(&request);
    let mut stdout = std::io::stdout().lock();
    if writeln!(stdout, "{response}").is_err() {
        return ExitCode::FAILURE;
    }

    ExitCode::SUCCESS
}
