use std::io::{self, Read, Write};

const N: usize = 256;
const STRIDE: usize = N + 2;
const CELLS: usize = STRIDE * STRIDE;

fn sweep(src: &[i64], dst: &mut [i64]) {
    for y in 1..=N {
        for x in 1..=N {
            let i = y * STRIDE + x;
            dst[i] = (src[i] + src[i - 1] + src[i + 1] + src[i - STRIDE] + src[i + STRIDE]) / 5;
        }
    }
}

fn main() -> io::Result<()> {
    let mut a = vec![0_i64; CELLS];
    let mut b = vec![0_i64; CELLS];
    let mut input = io::stdin().lock();
    let mut row = [0; N];
    for y in 1..=N {
        input.read_exact(&mut row)?;
        for x in 1..=N {
            a[y * STRIDE + x] = i64::from(row[x - 1]);
        }
    }
    if input.read(&mut [0])? != 0 {
        return Err(io::ErrorKind::InvalidData.into());
    }
    for _ in 0..32 {
        sweep(&a, &mut b);
        sweep(&b, &mut a);
    }
    let mut output = io::BufWriter::new(io::stdout().lock());
    for y in 1..=N {
        for x in 1..=N {
            row[x - 1] = a[y * STRIDE + x] as u8;
        }
        output.write_all(&row)?;
    }
    output.flush()
}
