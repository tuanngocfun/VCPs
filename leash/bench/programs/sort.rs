use std::io::{self, Read, Write};

const N: usize = 262144;

fn main() -> io::Result<()> {
    let mut input = io::stdin().lock();
    let mut wire = vec![0u8; 2 * N];
    if input.read_exact(&mut wire).is_err() || input.read(&mut [0u8; 1])? != 0 {
        std::process::exit(2);
    }
    let mut keys = vec![0i64; N];
    let mut scratch = vec![0i64; N];
    for (key, pair) in keys.iter_mut().zip(wire.chunks_exact(2)) {
        *key = u16::from_le_bytes([pair[0], pair[1]]) as i64;
    }

    let mut width = 1;
    while width < N {
        for start in (0..N).step_by(2 * width) {
            let mid = start + width;
            let end = mid + width;
            let (mut left, mut right) = (start, mid);
            for dest in &mut scratch[start..end] {
                if right == end || (left < mid && keys[left] <= keys[right]) {
                    *dest = keys[left];
                    left += 1;
                } else {
                    *dest = keys[right];
                    right += 1;
                }
            }
        }
        keys.copy_from_slice(&scratch);
        width *= 2;
    }
    for (&key, pair) in keys.iter().zip(wire.chunks_exact_mut(2)) {
        pair.copy_from_slice(&(key as u16).to_le_bytes());
    }
    let mut output = io::stdout().lock();
    output.write_all(&wire)?;
    output.flush()
}
