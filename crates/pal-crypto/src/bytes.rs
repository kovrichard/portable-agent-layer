/// The two fixed-size parts of `bytes`, or `None` when it is not exactly `A + B` bytes long.
pub(crate) fn split_exact<const A: usize, const B: usize>(
    bytes: &[u8],
) -> Option<(&[u8; A], &[u8; B])> {
    if bytes.len() != A + B {
        return None;
    }

    Some((bytes.first_chunk()?, bytes.last_chunk()?))
}
