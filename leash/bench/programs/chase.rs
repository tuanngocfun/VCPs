use std::io::{self, Read, Write};

const SMALL: usize = 2048;
const LARGE: usize = 1_048_576;

fn main() -> io::Result<()> {
    let mut input = io::stdin().lock();
    let mut flag = [0];
    input.read_exact(&mut flag)?;
    let count = match flag[0] {
        0 => SMALL,
        1 => LARGE,
        _ => return Err(io::ErrorKind::InvalidData.into()),
    };
    let mut links = vec![0_i64; count];
    let mut bytes = [0; 3 * SMALL];
    for block in links.chunks_exact_mut(SMALL) {
        input.read_exact(&mut bytes)?;
        for (slot, b) in block.iter_mut().zip(bytes.chunks_exact(3)) {
            let value = i64::from(b[0]) + 256 * i64::from(b[1]) + 65536 * i64::from(b[2]);
            if value >= count as i64 {
                return Err(io::ErrorKind::InvalidData.into());
            }
            *slot = value;
        }
    }
    if input.read(&mut [0])? != 0 {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let mut node = 0_i64;
    let mut total = 0_i64;
    for step in 0..4_194_304_i64 {
        node = links[node as usize];
        total += node * (1 + step % 256);
    }
    writeln!(io::stdout().lock(), "{}", total)
}
